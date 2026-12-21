import QRCode from "qrcode";

export async function qrSvg(text: string, dark = "#2b1b17"): Promise<string> {
  return QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark, light: "#ffffff" } });
}
