import type { createProjection } from "@open-neo-rts/sim";

/** Both local and LAN hosts resolve handles in the issuing seat's view before command validation. */
export function resolveOrderPayload(
  type: unknown,
  payload: unknown,
  projection: Pick<ReturnType<typeof createProjection>, "resolve">,
) {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    payload = { ...payload };
    const fields = payload as Record<string, unknown>;
    if (type === "unit.load" || type === "unit.unload") {
      if (Array.isArray(fields.entities))
        fields.entities = fields.entities.map(
          (handle) => projection.resolve(handle, "unit.orders") ?? -1,
        );
      fields.entity = projection.resolve(fields.entity, "unit.orders") ?? -1;
    } else if (type === "commander.activate") {
      fields.entity = projection.resolve(fields.entity, "commander.abilities") ?? -1;
    } else if (type === "unit.deploy") {
      if (Array.isArray(fields.entities))
        fields.entities = fields.entities.map(
          (handle) => projection.resolve(handle, "unit.abilities") ?? -1,
        );
    } else if (
      type === "unit.move" ||
      type === "unit.attackMove" ||
      type === "unit.stop" ||
      type === "unit.hold" ||
      type === "unit.harvest" ||
      type === "unit.attack"
    ) {
      if (Array.isArray(fields.entities))
        fields.entities = fields.entities.map(
          (handle) => projection.resolve(handle, "unit.orders") ?? -1,
        );
      if (type === "unit.attack") fields.entity = projection.resolve(fields.entity) ?? -1;
    } else if (
      type === "economy.build" ||
      type === "economy.assistConstruction" ||
      type === "economy.repair" ||
      type === "economy.salvage"
    ) {
      if (Array.isArray(fields.builders))
        fields.builders = fields.builders.map(
          (handle) => projection.resolve(handle, "economy.build") ?? -1,
        );
      if (
        type === "economy.assistConstruction" ||
        type === "economy.repair" ||
        type === "economy.salvage"
      )
        fields.entity = projection.resolve(fields.entity) ?? -1;
    } else if (
      type === "debug.remove" ||
      type === "debug.setHealth" ||
      type === "economy.power" ||
      type === "economy.cancelConstruction" ||
      type === "economy.sell" ||
      type === "economy.cancelRepair" ||
      type === "production.enqueue" ||
      type === "production.rally"
    )
      fields.entity = projection.resolve(fields.entity) ?? -1;
    else if (
      type === "production.cancel" ||
      type === "unit.cancelQueued" ||
      type === "unit.editQueued"
    )
      fields.item = projection.resolve(fields.item) ?? -1;
  }
  return payload;
}
