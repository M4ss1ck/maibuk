export type SearchItemKind = "book" | "chapter" | "note" | "canvas";

export type SearchField = "title" | "subtitle" | "description" | "content" | "card";

export interface SearchBlock {
  field: SearchField;
  blockIndex: number;
  text: string;
}

export interface IndexedSearchBlock extends SearchBlock {
  itemKind: SearchItemKind;
  itemId: string;
  bookId: string | null;
}

export interface SearchLibraryOptions {
  query: string;
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
  kinds?: readonly SearchItemKind[];
  bookId?: string;
  openBookId?: string | null;
  limit?: number;
  cursor?: string | null;
}

export interface SearchResultIds {
  itemId: string;
  bookId: string | null;
  canvasId?: string;
  cardId?: string;
}

export interface SearchHandoff {
  query: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
}
export interface SearchSnippet {
  text: string;
  highlights: Array<[number, number]>;
}

export interface SearchResult {
  kind: SearchItemKind;
  ids: SearchResultIds;
  title: string;
  matchCount: number;
  snippet: SearchSnippet;
  firstMatchOffset: number;
}

export interface SearchResults {
  results: SearchResult[];
  nextCursor?: string;
}

export interface SearchError {
  error: "invalid-regex";
  message: string;
}

export type SearchLibraryResult = SearchResults | SearchError;
