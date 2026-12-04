// The two dialogs: who wrote the message, and how to pass a board on.

import { BoardView } from "./board-view.js";
import { cleanAuthor } from "./codec.js";
import { copyText, shareUrl } from "./share.js";
import { $ } from "./ui.js";

const CHOICES = ["share", "save", "both"];

/**
 * Ask who is writing, and what to do with the board: only share it ("share"),
 * only save it ("save"), or both ("both"). Resolves to `{ author, choice }`,
 * or null if the dialog was dismissed.
 */
export function askAuthor(suggestion) {
  const dialog = $("#authorDialog");
  const input = $("#authorInput");
  input.value = suggestion;
  dialog.returnValue = "";
  // Enter would press the first of the buttons, "kun del": it is "gem og del", as before.
  input.onkeydown = (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    $("#saveShareButton").click();
  };
  dialog.showModal();
  input.select();
  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => resolve(CHOICES.includes(dialog.returnValue) ? { author: cleanAuthor(input.value), choice: dialog.returnValue } : null),
      { once: true },
    );
  });
}

/**
 * Show a board with its link and the ways to pass it on.
 * @param {object} board
 * @param {object} options `title` of the board, `heading` of the dialog, and
 *   `note`: a word about the board, such as that it did not get into the gallery.
 */
export function showShareDialog(board, { title, heading, note = "" }) {
  const url = shareUrl(board);

  $("#shareHeading").textContent = heading;
  $("#shareTitle").textContent = board.author ? `${title} — af ${board.author}` : title;
  new BoardView($("#sharePreview")).render(board.tiles, { label: title });
  $("#shareLink").value = url;
  $("#copyButton").textContent = "kopiér link";
  $("#nativeShareButton").hidden = typeof navigator.share !== "function";
  $("#shareNote").textContent = note;
  $("#shareNote").hidden = !note;

  $("#copyButton").onclick = async () => {
    const copied = await copyText(url);
    // Without clipboard access, leave the link selected so it can be copied by hand.
    if (!copied) $("#shareLink").select();
    $("#copyButton").textContent = copied ? "kopieret!" : "markeret – kopiér selv";
  };
  $("#nativeShareButton").onclick = () => {
    navigator.share({ title: "nizzedart.de", text: title, url }).catch(() => {
      // The share sheet was dismissed.
    });
  };

  $("#shareDialog").showModal();
}
