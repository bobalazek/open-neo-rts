import type { MatchSetup } from "@open-neo-rts/sim";
import { hostDuel, type Order } from ".";

const port = globalThis as unknown as {
  onmessage: (event: MessageEvent<MatchSetup | Order | "start">) => void;
  postMessage: (value: { seat: number; message: string } | "ended") => void;
};
let duel: ReturnType<typeof hostDuel>;
port.onmessage = ({ data }) => {
  if (data === "start") {
    const timer = setInterval(() => {
      if (duel.tick()) {
        clearInterval(timer);
        port.postMessage("ended");
      }
    }, 50);
  } else if ("action" in data) duel.order(data);
  else duel = hostDuel(data, (seat, message) => port.postMessage({ seat, message }));
};
