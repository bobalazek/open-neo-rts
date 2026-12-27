export const LAN_VERSION = 2;
export const ROOM_CODE = /^[A-Z2-9]{6}$/;

export interface OpenRoom {
  code: string;
  host: string;
}

export interface ListedHost {
  address: string;
  status: "online" | "incompatible" | "offline";
  rooms: OpenRoom[];
}

export interface RoomInfo extends OpenRoom {
  guest?: string;
  listed: boolean;
  ready: boolean[];
  startingIn?: number;
}
