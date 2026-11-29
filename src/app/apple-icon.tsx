import { ImageResponse } from "next/og";
import { SimboloApp } from "./icone/marca";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<SimboloApp tam={180} margem={0.1} />, size);
}
