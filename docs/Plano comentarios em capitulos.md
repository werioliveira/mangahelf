# Plano revisado: Comentários em capítulos

(Conteúdo fornecido pelo usuário: revisão do plano original e versão melhorada.)

Ver mensagem do usuário para detalhes completos. Itens principais:
- Paginação por cursor (created_at, id)
- Respostas (parent_id, root_id), um nível
- Edição (edited_at)
- Soft delete com "Comentário removido"
- Validações/sanitização server-side, limite de tamanho
- Moderação: reports, pin, hide, auditoria
- like_count denormalizado, ordenação top/recent
- auth opcional no GET
- comment_count no capítulo
- spoiler ||spoiler||
- Frontend: useSWRInfinite, optimistic updates
- Anexos via presigned S3 + worker Asynq
- Visual rico: avatar, badges, lightbox, spoiler blur, replies colapsáveis
