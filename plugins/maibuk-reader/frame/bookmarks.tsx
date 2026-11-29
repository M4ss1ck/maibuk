/** @jsxImportSource preact */
/*
 * Bookmarks (#958): the spots the author marks on purpose, and the list in the
 * side panel that jumps to or removes one. `entry.ts` owns the list and posts
 * every change to the Worker, which stores it; this module only compares
 * Reading Positions, dates each row, and draws the list.
 */

import type { ComponentChildren } from "preact";
import { Icon, IconButton } from "./kit";
import { fill } from "./shelf-query";
import type { Bookmark, ReadingPosition } from "./types";

/** Whether two Reading Positions name the same spot, by their format's own locator. */
export function samePlace(a: ReadingPosition, b: ReadingPosition): boolean {
  if (a.kind === "page" && b.kind === "page") return a.page === b.page;
  if (a.kind === "cfi" && b.kind === "cfi") return a.cfi === b.cfi;
  if (a.kind === "section" && b.kind === "section") {
    return a.index === b.index && Math.abs(a.fraction - b.fraction) < 1e-6;
  }
  return false;
}

/** "Today", "Yesterday", or a short day and month in the app language. */
export function bookmarkWhen(
  createdAt: number,
  now: number,
  language: string,
  labels: { bookmarkToday: string; bookmarkYesterday: string }
): string {
  const day = (time: number) => {
    const date = new Date(time);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
  };
  const days = day(now) - day(createdAt);
  if (days === 0) return labels.bookmarkToday;
  if (days === 1) return labels.bookmarkYesterday;
  return new Intl.DateTimeFormat(language, { day: "numeric", month: "short" }).format(
    new Date(createdAt)
  );
}

export interface BookmarksLabels {
  bookmarks: string;
  bookmarksCountOne: string;
  bookmarksCountOther: string;
  bookmarksEmpty: string;
  bookmarksError: string;
  bookmarksHint: string;
  bookmarkRemoveNamed: string;
  bookmarkHere: string;
  bookmarkToday: string;
  bookmarkYesterday: string;
}

export interface BookmarksPanelProps {
  /** Newest first; null when the Worker could not read them. */
  bookmarks: Bookmark[] | null;
  /** The Bookmark at the spot on screen, or null. */
  here: string | null;
  labels: BookmarksLabels;
  language: string;
  onJump(id: string): void;
  onRemove(id: string): void;
}

/** The Bookmarks tab of the side panel, as drawn in "Reading · desktop + Bookmarks". */
export function BookmarksPanel(props: BookmarksPanelProps) {
  const { bookmarks, labels } = props;
  const now = Date.now();
  let body: ComponentChildren;
  if (bookmarks === null) {
    body = (
      <p class="bookmarks__state" role="alert">
        {labels.bookmarksError}
      </p>
    );
  } else if (bookmarks.length === 0) {
    body = <p class="bookmarks__state">{labels.bookmarksEmpty}</p>;
  } else {
    body = (
      <>
        <p class="bookmarks__count">
          {fill(bookmarks.length === 1 ? labels.bookmarksCountOne : labels.bookmarksCountOther, {
            count: bookmarks.length,
          })}
        </p>
        <ul class="bookmarks__list">
          {bookmarks.map((bookmark) => {
            const here = bookmark.id === props.here;
            const where = here
              ? fill(labels.bookmarkHere, { where: bookmark.where })
              : bookmark.where;
            return (
              <li key={bookmark.id} class={here ? "bookmark bookmark--here" : "bookmark"}>
                <span class="bookmark__icon" aria-hidden="true">
                  <Icon name="bookmark" />
                </span>
                <button
                  type="button"
                  class="bookmark__jump"
                  aria-current={here ? "location" : undefined}
                  onClick={() => props.onJump(bookmark.id)}
                >
                  <span class="bookmark__head">
                    <span>{where}</span>
                    <span class="bookmark__when">
                      {bookmarkWhen(bookmark.createdAt, now, props.language, labels)}
                    </span>
                  </span>
                  {bookmark.text === "" ? null : (
                    <span class="bookmark__text">{bookmark.text}</span>
                  )}
                </button>
                <IconButton
                  label={fill(labels.bookmarkRemoveNamed, { where: bookmark.where })}
                  icon="close"
                  style={{ width: "32px", height: "32px" }}
                  onClick={() => props.onRemove(bookmark.id)}
                />
              </li>
            );
          })}
        </ul>
      </>
    );
  }
  return (
    <div
      id="bookmarks-panel"
      role="tabpanel"
      aria-labelledby="side-tab-bookmarks"
      class="bookmarks"
    >
      <div class="bookmarks__body">{body}</div>
      <p class="bookmarks__hint">{labels.bookmarksHint}</p>
    </div>
  );
}
