package s3

import (
	"context"
	"fmt"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/mangashelf/mangashelf/internal/ports"
)

// CreateMultipart inicia um upload multipart no bucket.
func (s *S3) CreateMultipart(ctx context.Context, key string) (string, error) {
	out, err := s.client.CreateMultipartUpload(ctx, &s3.CreateMultipartUploadInput{
		Bucket: aws.String(s.bucket),
		Key:    aws.String(key),
	})
	if err != nil {
		return "", err
	}
	return aws.ToString(out.UploadId), nil
}

// PresignPutPart gera uma URL pré-assinada para o envio de uma parte.
func (s *S3) PresignPutPart(ctx context.Context, key, uploadID string, partNumber int32, ttl time.Duration) (string, error) {
	presignClient := s3.NewPresignClient(s.client)
	req, err := presignClient.PresignUploadPart(ctx, &s3.UploadPartInput{
		Bucket:     aws.String(s.bucket),
		Key:        aws.String(key),
		UploadId:   aws.String(uploadID),
		PartNumber: aws.Int32(partNumber),
	}, func(opts *s3.PresignOptions) {
		opts.Expires = ttl
	})
	if err != nil {
		return "", err
	}
	return req.URL, nil
}

// CompleteMultipart finaliza o upload concatenando as partes.
func (s *S3) CompleteMultipart(ctx context.Context, key, uploadID string, parts []ports.CompletedPart) error {
	completed := make([]types.CompletedPart, 0, len(parts))
	for _, p := range parts {
		completed = append(completed, types.CompletedPart{
			PartNumber: aws.Int32(p.PartNumber),
			ETag:       aws.String(p.ETag),
		})
	}
	_, err := s.client.CompleteMultipartUpload(ctx, &s3.CompleteMultipartUploadInput{
		Bucket:          aws.String(s.bucket),
		Key:             aws.String(key),
		UploadId:        aws.String(uploadID),
		MultipartUpload: &types.CompletedMultipartUpload{Parts: completed},
	})
	return err
}

// AbortMultipart cancela um upload multipart, liberando as partes enviadas.
func (s *S3) AbortMultipart(ctx context.Context, key, uploadID string) error {
	_, err := s.client.AbortMultipartUpload(ctx, &s3.AbortMultipartUploadInput{
		Bucket:   aws.String(s.bucket),
		Key:      aws.String(key),
		UploadId: aws.String(uploadID),
	})
	return err
}

// Copy copia um objeto dentro do bucket (usado na publicação staging -> final).
func (s *S3) Copy(ctx context.Context, srcKey, dstKey string) error {
	_, err := s.client.CopyObject(ctx, &s3.CopyObjectInput{
		Bucket:     aws.String(s.bucket),
		Key:        aws.String(dstKey),
		CopySource: aws.String(s.bucket + "/" + srcKey),
	})
	return err
}

// DeletePrefix apaga todos os objetos sob um prefixo (ex.: limpeza de staging/).
// Páblica em lote para não estourar memória em prefixos grandes.
func (s *S3) DeletePrefix(ctx context.Context, prefix string) error {
	const batchSize = 1000
	for {
		out, err := s.client.ListObjectsV2(ctx, &s3.ListObjectsV2Input{
			Bucket: aws.String(s.bucket),
			Prefix: aws.String(prefix),
		})
		if err != nil {
			return err
		}
		if len(out.Contents) == 0 {
			return nil
		}

		objs := make([]types.ObjectIdentifier, 0, len(out.Contents))
		for _, obj := range out.Contents {
			objs = append(objs, types.ObjectIdentifier{Key: obj.Key})
		}
		if len(objs) > batchSize {
			objs = objs[:batchSize]
		}

		_, err = s.client.DeleteObjects(ctx, &s3.DeleteObjectsInput{
			Bucket: aws.String(s.bucket),
			Delete: &types.Delete{Objects: objs},
		})
		if err != nil {
			return fmt.Errorf("delete objects prefix %q: %w", prefix, err)
		}

		// Se sobrou menos que o lote, terminamos (evita loop infinito em
		// consistência eventual).
		if len(out.Contents) <= batchSize {
			return nil
		}
	}
}

var _ ports.MultipartStorage = (*S3)(nil)