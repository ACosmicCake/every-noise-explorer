// A hidden realm for testing the player: one real item per kind of source. Open it with #realm=_test. Not in the realm menu.
// node: [id, name, parent, x, y, colour, items, chunk, note]
(window.EN_REALM_DATA = window.EN_REALM_DATA || {})["_test"] = {
  title: "Player test",
  nodes: [
    ["t", "Player test", "", 500, 500, "#8a7f99", 0, -1, ""],
    ["files", "Sound files", "t", 300, 360, "#3f8f5a", 6, 0, ""],
    ["embeds", "Players from the source", "t", 700, 360, "#c2582b", 4, 0, ""],
    ["live", "Live radio", "t", 320, 690, "#2f6fb5", 1, 0, ""],
    ["empty", "Nothing here yet", "t", 690, 680, "#9a9a9a", 0, -1, "No recording of this has been found yet. This node shows how an empty node says why."]
  ]
};
