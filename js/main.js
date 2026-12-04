// Puts the page together: the board in play, the menu with the gallery and
// the saved boards, and the dialogs for passing a board on.

import { galleryApi } from "./api.js";
import { renderCards } from "./cards.js";
import { decodeBoard, encodeBoard } from "./codec.js";
import { API_URL, GALLERY_URL } from "./config.js";
import { askAuthor, showShareDialog } from "./dialogs.js";
import { Library, ORIGINAL } from "./library.js";
import { takeLink } from "./share.js";
import { $, toast } from "./ui.js";
import { Workspace } from "./workspace.js";

const GALLERY_PAGE = 12;

/** The design is drawn for a window this size, in pixels. */
const DESIGN = { width: 1280, height: 730, frame: 368, board: 517 };
/** On a narrow screen, standing up, the table goes under the board (keep in step with styles.css). */
const NARROW = window.matchMedia("(max-aspect-ratio: 1/1) and (max-width: 999.98px)");
/** In pixels, from the design for a phone: above the board, from the board to the table, the least of the table to see, the margin. */
const NARROW_LAYOUT = { above: 74, below: 52, table: 150, gutter: 18 };

/** How many boards saved here, but not in the gallery yet, are sent to it each time the page opens. */
const UPLOADS_AT_START = 10;

const api = galleryApi(API_URL);
const library = new Library(browserStorage());
const workspace = new Workspace({
  stage: $("#stage"),
  felt: $("#felt"),
  zone: $("#tableZone"),
  onChange: onWorkspaceChange,
  notify: toast,
});

let galleryShown = GALLERY_PAGE;
let isSaving = false;
/** The window size the board on a narrow screen was last fitted to. */
let narrowSize = null;

fitToWindow();
bindControls();
// The site opens on the original board, or on the board in the link it was opened with.
useBoard(ORIGINAL);
openLinkedBoard();
loadGallery();
// The letters are measured in the board font: lay them out again once it is there.
document.fonts?.ready.then(() => workspace.relayout());

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    // Storage is blocked: the page works, but remembers nothing.
    return { getItem: () => null, setItem() {} };
  }
}

/**
 * Scale the page to the window: as in the design on a wide screen. On a narrow
 * one, as wide as it goes, but no taller than leaves room under the board for
 * its buttons and the table, so the whole of it fits on the screen.
 */
function fitToWindow() {
  const { innerWidth: width, innerHeight: height } = window;
  if (!NARROW.matches) narrowSize = null;
  const fitted = NARROW.matches ? narrowScale(width, height) : Math.max(Math.min(width / DESIGN.width, height / DESIGN.height), 0.3);
  if (fitted === null) return;
  document.documentElement.style.setProperty("--s", fitted.toFixed(4));
}

function narrowScale(width, height) {
  // A phone's toolbars come and go as the page scrolls, and the keyboard takes
  // half the screen: the board keeps its size through that, and only changes
  // when the phone is turned, or the window is made a quite different size.
  if (narrowSize && narrowSize.width === width && Math.abs(narrowSize.height - height) < 160) return null;
  narrowSize = { width, height };
  const table = Math.max(NARROW_LAYOUT.table, height * 0.26);
  const tall = (height - NARROW_LAYOUT.above - NARROW_LAYOUT.below - table) / DESIGN.board;
  return Math.max(Math.min((width - 2 * NARROW_LAYOUT.gutter) / DESIGN.frame, tall, 1.4), 0.6);
}

// --- The board in play -------------------------------------------------------

/**
 * Put a board's letters in play, as the board was left. `draft` is how they
 * lay before, to have that back. Where they lie is not kept: a reload starts
 * the board afresh.
 */
function useBoard(board, draft = []) {
  library.source = board;
  workspace.setSource(board.tiles, draft, seedOf(board));
  showSource();
}

/** The board just saved from what is in play becomes the board in play, with every letter left where it lies. */
function carryOn(board) {
  library.source = board;
  workspace.carryOn(board.tiles, seedOf(board));
  showSource();
}

function showSource() {
  library.save();
  const board = library.source;
  $("#byline").textContent = board.author ? `lavet af ${board.author}` : "";
  renderLists();
}

/** Makes the letters left over of a board lie the same way each time it is put in play. */
function seedOf(board) {
  return parseInt(board.id.slice(0, 8), 16);
}

/** Like `useBoard`, for when the user picks another board: what they were doing can be had back. */
function switchTo(board) {
  const previous = workspace.isTouched ? { board: library.source, draft: workspace.draft } : null;
  closeMenu();
  useBoard(board);
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (previous) toast("Din kladde er lagt til side.", { label: "Fortryd", run: () => useBoard(previous.board, previous.draft) });
}

function onWorkspaceChange() {
  $("#originalButton").classList.toggle("is-held", workspace.showingOriginal);
  // On a phone, the buttons under the board are the ones that do something now (styles.css).
  $("#stage").classList.toggle("is-board-empty", workspace.isEmpty);
  $("#stage").classList.toggle("is-board-as-original", workspace.isAsOriginal);
}

/** Save what is on the board as a new board, and pass it on: or only the one, or only the other. */
async function saveBoard() {
  if (isSaving) return;
  const tiles = workspace.result();
  if (!tiles) {
    toast("Sæt nogle bogstaver op på tavlen først.");
    return;
  }
  // A board that says just what one already does is not saved again: that one is passed on.
  const same = library.sameAs(tiles);
  if (same) {
    await share(same, "den tavle findes allerede – send den videre");
    return;
  }

  isSaving = true;
  const answer = await askAuthor(library.author).finally(() => {
    isSaving = false;
  });
  if (answer === null) return;

  const { author, choice } = answer;
  library.author = author;
  const made = decodeBoard(encodeBoard({ tiles, author, parentId: library.source.id }));
  if (choice === "share") {
    // Only its link: it is not kept here, nor sent to the gallery, and the board in play stays as it is.
    library.save();
    showShareDialog(made, { title: library.titleOf(made), heading: "del tavlen", note: "Den er ikke gemt, og kommer ikke i galleriet." });
    return;
  }

  const board = library.keep(made, "mine");
  carryOn(board);
  if (choice === "both") {
    await share(board, "gemt! send den videre");
    return;
  }
  if (!api) {
    toast("Tavlen er gemt.");
    return;
  }
  toast((await upload(board)) ? "Tavlen er gemt i galleriet." : NOT_UPLOADED);
}

const NOT_UPLOADED = "Den kom ikke med i galleriet lige nu. Siden prøver igen, næste gang den åbnes.";

/** Show a board's link. A board saved here goes into the gallery first, if it can, to have its short link. */
async function share(board, heading = "del tavlen") {
  const shown = board.origin === "mine" ? ((await upload(board)) ?? board) : board;
  showShareDialog(shown, {
    title: library.titleOf(shown),
    heading,
    note: api && shown.origin === "mine" ? NOT_UPLOADED : "",
  });
}

/** Put a board saved here in the gallery. Resolves to the board as the gallery lists it, or null if it could not. */
async function upload(board) {
  // Never a copy of a board the gallery has: that one it is.
  const known = library.inGallery(board);
  if (known?.shortId) return library.addToGallery(board, known.shortId);
  if (!api) return null;
  try {
    const shared = library.addToGallery(board, await api.save(board.code));
    renderLists();
    return shared;
  } catch {
    return null;
  }
}

/** Send the boards saved here, but not in the gallery yet (saved offline, or before there was a server), to it. */
async function uploadUnsent() {
  for (const board of library.unsent.slice(0, UPLOADS_AT_START)) {
    if (!(await upload(board))) return;
  }
}

// --- Boards from elsewhere -----------------------------------------------------

/** If the page was opened through a share link, put that board in play. */
async function openLinkedBoard() {
  const link = takeLink();
  if (link === null) return;
  let board;
  try {
    if (link.shortId) {
      // A board in the gallery, by its short id.
      if (!api) throw new Error("No gallery to ask");
      board = library.addToGallery(decodeBoard(await api.get(link.shortId)), link.shortId);
    } else {
      board = library.keep(decodeBoard(link.code), "link");
    }
  } catch {
    toast("Linket virker desværre ikke.");
    return;
  }
  switchTo(board);
  toast(board.author ? `${board.author} har sendt dig en tavle. Byg videre på den!` : "Du har fået en tavle. Byg videre på den!");
}

async function loadGallery() {
  try {
    if (api) {
      library.setGallery(await api.list());
    } else {
      const response = await fetch(GALLERY_URL, { cache: "no-cache" });
      if (!response.ok) throw new Error(response.statusText);
      library.setGallery(await response.json());
    }
  } catch {
    // Offline, or no gallery yet: everything else still works.
  }
  renderLists();
  await uploadUnsent();
}

// --- The menu ------------------------------------------------------------------

function openMenu() {
  $("#menu").hidden = false;
  $("#menuBackdrop").hidden = false;
  $("#menuButton").setAttribute("aria-expanded", "true");
  $("#menuCloseButton").focus();
}

function closeMenu() {
  if ($("#menu").hidden) return;
  $("#menu").hidden = true;
  $("#menuBackdrop").hidden = true;
  $("#menuButton").setAttribute("aria-expanded", "false");
}

function renderLists() {
  const options = { library, activeId: library.source.id, onUse: switchTo, onShare: (board) => share(board) };

  const gallery = library.listed;
  renderCards($("#galleryList"), gallery.slice(0, galleryShown), { ...options, onForget: forget });
  $("#galleryMoreButton").hidden = gallery.length <= galleryShown;
  $("#galleryEmpty").hidden = gallery.length > 0;

  renderCards($("#originalsList"), [ORIGINAL], options);
}

function forget(board) {
  const putBack = library.forget(board.id);
  renderLists();
  toast("Tavlen er slettet.", {
    label: "Fortryd",
    run: () => {
      putBack();
      renderLists();
    },
  });
}

// --- Controls --------------------------------------------------------------------

function bindControls() {
  $("#saveButton").addEventListener("click", saveBoard);
  $("#removeButton").addEventListener("click", () => workspace.removeAll());
  $("#scatterButton").addEventListener("click", (event) => {
    // The dice rolls (styles.css).
    const dice = event.currentTarget;
    dice.classList.remove("is-rolling");
    void dice.offsetWidth; // roll again if it is still rolling
    dice.classList.add("is-rolling");
    workspace.scatter();
  });
  $("#scatterButton").addEventListener("animationend", (event) => event.currentTarget.classList.remove("is-rolling"));
  $("#sortButton").addEventListener("click", () => workspace.sortTable());
  $("#spaceButton").addEventListener("click", () => workspace.space());
  $("#newLineButton").addEventListener("click", () => workspace.newLine());
  $("#backspaceButton").addEventListener("click", () => workspace.backspace());
  $("#turnButton").addEventListener("click", () => {
    workspace.turning = !workspace.turning;
    $("#turnButton").setAttribute("aria-pressed", String(workspace.turning));
  });
  holdToShowOriginal($("#originalButton"));
  $("#authorCancelButton").addEventListener("click", () => $("#authorDialog").close());
  $("#menuButton").addEventListener("click", () => ($("#menu").hidden ? openMenu() : closeMenu()));
  $("#menuCloseButton").addEventListener("click", closeMenu);
  $("#menuBackdrop").addEventListener("click", closeMenu);
  $("#galleryMoreButton").addEventListener("click", () => {
    galleryShown += GALLERY_PAGE;
    renderLists();
  });

  // A pressed button gives the keyboard back to the board, so that a space typed
  // afterwards is a space, and not another press of the button.
  $("#stage").addEventListener("click", (event) => event.target.closest(".play button")?.blur());

  document.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", () => {
    fitToWindow();
    workspace.relayout();
  });
  window.addEventListener("hashchange", openLinkedBoard);
  // A phone may throw the page away while it is in the background.
  window.addEventListener("pagehide", () => library.save());
}

/** "vis original" shows the previous message for as long as it is held down, by pointer or key. */
function holdToShowOriginal(button) {
  const show = (on) => workspace.showOriginal(on);
  button.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      // Only real pointers can be captured; scripted ones (in tests) cannot.
    }
    show(true);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) button.addEventListener(type, () => show(false));
  button.addEventListener("keydown", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    show(true);
  });
  button.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") show(false);
  });
  // A long press on a touch screen would otherwise bring up a menu.
  button.addEventListener("contextmenu", (event) => event.preventDefault());
}

function onKeyDown(event) {
  if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
  if (!$("#menu").hidden) {
    if (event.key === "Escape") closeMenu();
    return;
  }
  const target = event.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
    // Space and Enter belong to the button or link that has the focus.
    if ((event.key === " " || event.key === "Enter") && target.closest("button, a, summary")) return;
  }
  if (workspace.handleKey(event)) event.preventDefault();
}
