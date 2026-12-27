import type { RoomInfo } from "@open-neo-rts/net";
import { setText, text } from "../../shared";

export function showLobby(
  section: HTMLElement,
  room: RoomInfo,
  seat: number,
  origin: string,
  ready: () => void,
) {
  const panel = section.querySelector<HTMLElement>("[data-lobby]")!;
  panel.hidden = false;
  section.querySelector<HTMLElement>("[data-browser]")!.hidden = true;
  const title = section.querySelector("h1")!;
  setText(title, text("ui.lan.room", { code: room.code }));
  const rows = panel.querySelectorAll("li");
  rows.forEach((row, index) => {
    const label = index ? room.guest : room.host;
    if (!label) {
      setText(row, text("ui.lan.waiting"));
      return;
    }
    setText(
      row,
      [
        label,
        text(index === seat - 1 ? "ui.lan.you" : "ui.lan.opponent", { team: index + 1 }),
        index === 0 ? text("ui.lan.room-host") : "",
        room.ready[index] ? text("ui.lan.ready") : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  });
  const bothReady = room.ready.length === 2 && room.ready.every(Boolean);
  const start = panel.querySelector<HTMLButtonElement>("[data-start-match]")!;
  start.hidden = seat !== 1;
  start.disabled = !bothReady || room.startingIn !== undefined;
  start.classList.toggle("primary", !start.disabled);
  const status = panel.querySelector("[data-start-status]")!;
  if (room.startingIn !== undefined)
    setText(status, text("ui.lan.countdown", { seconds: room.startingIn }));
  else if (bothReady) setText(status, text(seat === 1 ? "ui.lan.can-start" : "ui.lan.wait-host"));
  else setText(status, text(room.guest ? "ui.lan.ready-help" : "ui.lan.invite-help"));
  const button = panel.querySelector<HTMLButtonElement>("[data-ready]")!;
  setText(button, text(room.ready[seat - 1] ? "ui.lan.cancel-ready" : "ui.lan.ready"));
  button.disabled = !room.guest;
  button.classList.toggle("primary", !!room.guest && !room.ready[seat - 1]);
  button.onclick = ready;
  const input = panel.querySelector("input")!;
  const invite = new URL(`/lobby/${room.code}`, origin).href;
  if (input.value !== invite) input.value = invite;
  const copy = panel.querySelector<HTMLButtonElement>("[data-copy]")!;
  copy.onclick = async () => {
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      copy.textContent = text("ui.lan.copied");
    } catch {
      input.focus();
      input.select();
      copy.textContent = text("ui.lan.select");
    }
  };
}
