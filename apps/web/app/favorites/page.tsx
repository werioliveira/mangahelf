import type { Metadata } from "next";
import FavoritesClient from "./FavoritesClient";

export const metadata: Metadata = {
  title: "Favoritos",
  description: "Seus títulos salvos no MangaShelf.",
};

export default function FavoritesPage() {
  return <FavoritesClient />;
}
