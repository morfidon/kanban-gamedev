let snapshot = {};
function studioDraw(r) {
  snapshot = r;
}
function addPanel(name, open) {
  const button = document.createElement("button");
  button.textContent = name;
  button.onclick = () => Promise.resolve().then(open).catch(fail);
  $("#panels").append(button);
}
function panel(name, body) {
  modal.innerHTML =
    "<header><b>" +
    esc(name) +
    '</b><button style="margin-left:auto" id="dismiss" aria-label="Zamknij">×</button></header><hr>' +
    body +
    '<p id="warning" role="alert"></p>';
  $("#dismiss").onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
