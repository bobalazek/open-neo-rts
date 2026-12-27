import { content } from "virtual:normal-catalog";
import { LAN_VERSION, type ListedHost, ROOM_CODE } from "@open-neo-rts/net";
import { SIM_VERSION } from "@open-neo-rts/sim";
import { setText, text } from "../../shared";
import { showLobby } from "../lobby";
import { connectMatch, forgetSeat, type LanMatch, savedSeat } from "./match";

function showHosts(panel: HTMLElement, hosts: ListedHost[]) {
  panel.replaceChildren();
  for (const { address, status, rooms } of hosts) {
    const group = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = address;
    group.append(heading);
    if (status === "online") {
      const linkTo = (path: string, label: string) => {
        const link = document.createElement("a");
        link.href = `http://${address}${path}`;
        link.referrerPolicy = "no-referrer";
        link.textContent = label;
        return link;
      };
      heading.append(linkTo("/multiplayer", text("ui.lan.open-host")));
      for (const room of rooms)
        group.append(
          linkTo(
            `/lobby/${room.code}`,
            text("ui.lan.open-room", { host: room.host, code: room.code }),
          ),
        );
    }
    if (!rooms.length) {
      const state = document.createElement("span");
      state.textContent = text(
        status === "online"
          ? "ui.lan.host-empty"
          : status === "incompatible"
            ? "ui.lan.incompatible"
            : "ui.lan.host-offline",
      );
      group.append(state);
    }
    panel.append(group);
  }
}

export function multiplayerScreen(
  root: HTMLElement,
  navigate: (path: string, notice?: string) => void,
  start: (match: LanMatch) => void,
  notice: string,
) {
  root.innerHTML = `<section class="setup-screen lan-screen">
    <header><button type="button" data-back>${text("ui.common.back")}</button><h1>${text("ui.lan.title")}</h1></header>
    <p class="preview-note">${text("ui.lan.rules")}</p>
    <p role="status" aria-live="polite"></p><p role="alert"></p>
    <div data-browser hidden>
      <div class="setup-columns">
        <section>
          <h2>${text("ui.lan.friends")}</h2>
          <label>${text("ui.lan.name")}<input name="name" maxlength="24" autocomplete="off"></label>
          <form><label>${text("ui.lan.code")}<input name="code" maxlength="6" autocomplete="off" autocapitalize="characters"></label>
          <button type="submit">${text("ui.lan.join")}</button></form>
          <div class="setup-actions"><button type="button" data-create class="primary">${text("ui.lan.create")}</button>
          <button type="button" data-public>${text("ui.lan.public")}</button></div>
        </section>
        <aside><h2>${text("ui.lan.directory")}</h2>
          <h3 data-local-host></h3><div data-rooms></div>
          <div data-hosts></div>
        </aside>
      </div>
    </div>
    <section data-lobby hidden>
      <ol aria-live="polite"><li></li><li></li></ol>
      <label>${text("ui.lan.invite")}<input readonly></label>
      <p role="status" data-start-status></p>
      <div class="setup-actions"><button type="button" data-copy>${text("ui.lan.copy")}</button>
      <button type="button" data-ready></button>
      <button type="button" data-start-match hidden disabled>${text("ui.lan.start")}</button></div>
    </section>
    <div class="setup-actions"><button type="button" data-resume-seat hidden>${text("ui.lan.resume")}</button>
    <button type="button" data-retry hidden>${text("ui.common.retry")}</button></div>
  </section>`;
  const section = root.querySelector("section")!;
  const status = section.querySelector<HTMLElement>('[role="status"]')!;
  const error = section.querySelector<HTMLElement>('[role="alert"]')!;
  const retry = section.querySelector<HTMLButtonElement>("[data-retry]")!;
  const resume = section.querySelector<HTMLButtonElement>("[data-resume-seat]")!;
  const name = section.querySelector<HTMLInputElement>('[name="name"]')!;
  const code = section.querySelector<HTMLInputElement>('[name="code"]')!;
  const invite = location.pathname.split("/")[2]?.toUpperCase() ?? "";
  section.querySelector("[data-local-host]")!.textContent = text("ui.lan.this-host", {
    address: location.host,
  });
  if (ROOM_CODE.test(invite)) {
    code.value = invite;
    section.querySelector("form button")?.classList.add("primary");
    section.querySelector("[data-create]")?.classList.remove("primary");
  }
  name.value = text("ui.lan.default-name");
  section.querySelector("button")!.onclick = () => navigate("/");
  retry.onclick = () => navigate("/multiplayer");
  error.textContent = notice;
  if (!document.querySelector('meta[name="neo-lan"]') || !content.catalog) {
    status.textContent = text(content.catalog ? "ui.lan.host-help" : "ui.skirmish.content-error");
    return;
  }
  status.textContent = text("ui.lan.connecting");
  const socket = new WebSocket(new URL("/rooms", location.href.replace(/^http/, "ws")));
  let handedOff = false;
  const send = (value: object) => socket.send(JSON.stringify(value));
  const join = (room: string) => {
    if (!ROOM_CODE.test(room)) {
      error.textContent = text("ui.lan.invalid");
      return;
    }
    send({ type: "join", code: room, name: name.value });
  };
  section.querySelector("form")!.onsubmit = (event) => {
    event.preventDefault();
    join(code.value.trim().toUpperCase());
  };
  for (const [selector, listed] of [
    ["[data-create]", false],
    ["[data-public]", true],
  ] as const)
    section.querySelector<HTMLButtonElement>(selector)!.onclick = () =>
      send({ type: "create", name: name.value, listed });
  resume.onclick = () => send({ type: "resume", ...savedSeat() });
  section.querySelector<HTMLButtonElement>("[data-start-match]")!.onclick = () =>
    send({ type: "start" });
  socket.onopen = () =>
    send({
      type: "hello",
      version: LAN_VERSION,
      sim: SIM_VERSION,
      hash: content.catalog?.gameplayHash,
    });
  socket.onclose = (event) => {
    section.querySelector<HTMLElement>("[data-browser]")!.hidden = true;
    section.querySelector<HTMLElement>("[data-lobby]")!.hidden = true;
    resume.hidden = true;
    status.textContent = text(event.reason === "version" ? "ui.lan.version" : "ui.lan.offline");
    retry.hidden = false;
  };
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    switch (msg.type) {
      case "hosts":
        showHosts(section.querySelector<HTMLElement>("[data-hosts]")!, msg.hosts);
        break;
      case "rooms": {
        const list = section.querySelector<HTMLElement>("[data-rooms]")!;
        list.replaceChildren();
        section.querySelector<HTMLElement>("[data-browser]")!.hidden = false;
        status.textContent = text("ui.lan.connected");
        resume.hidden = !savedSeat();
        if (!msg.rooms.length) list.textContent = text("ui.lan.empty");
        for (const room of msg.rooms) {
          const button = document.createElement("button");
          button.textContent = text("ui.lan.list-item", { host: room.host, code: room.code });
          button.onclick = () => join(room.code);
          list.append(button);
        }
        break;
      }
      case "room": {
        error.textContent = "";
        setText(status, text(msg.room.listed ? "ui.lan.list" : "ui.lan.private"));
        resume.hidden = true;
        showLobby(section, msg.room, msg.seat, msg.lanUrl ?? location.origin, () =>
          send({ type: "ready", ready: !msg.room.ready[msg.seat - 1] }),
        );
        const path = `/lobby/${msg.room.code}`;
        if (location.pathname !== path) history.replaceState(null, "", path);
        break;
      }
      case "start":
        handedOff = true;
        start(connectMatch(socket, msg.seat, msg.code, msg.token, msg.lastId ?? 0));
        break;
      case "closed":
        navigate("/multiplayer", text("ui.lan.closed"));
        break;
      case "error":
        if (msg.reason === "expired") {
          forgetSeat();
          resume.hidden = true;
        }
        error.textContent = text(
          msg.reason === "name"
            ? "ui.lan.bad-name"
            : msg.reason === "expired"
              ? "ui.lan.expired"
              : "ui.lan.unavailable",
        );
    }
  };
  return () => {
    if (handedOff) return;
    socket.onclose = null;
    socket.onmessage = null;
    socket.onopen = null;
    socket.close();
  };
}
