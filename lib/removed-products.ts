import { createHash } from "node:crypto";
import { REMOVED_PRODUCT_HASHES } from "./removed-product-hashes";
import { publicProductSlug } from "./product-model";

// Product pages removed with the Awin catalog (2026-12-19) that ChatGPT and Google still send
// visitors to. Used only when the product does not exist, so recreating it brings its page back.
const REMOVED: [id: string, destination: string][] = [
  ["notebook-acer-aspire-5-15-6-amd-ryzen-7-5700u-radeon-graphics-16gb-ddr4-512gb-ssd-linux-awin-115463-b3552aa29b22", "/produto/acer-aspire-5-notebook-15-6-amd-ryzen-5-512gb-ssd-16gb-b083lgfdgj"],
  ["notebook-positivo-master-n2240-core-i3-1115g4-8gb-ddr4-256gb-ssd-tela-14-fhd-windows-11-home-awin-115463-84c25bb22ed2", `/produto/${publicProductSlug("notebook-positivo-master-n2240-core-i3-1115g4-8gb-ddr4-256gb-ssd-tela-14-fhd-linux-awin-115463-d2e0ee46c009")}`],
  ["ssd-crucial-p3-500gb-nvme-m-2-2280-ct500p3ssd8-awin-115463-7a0a13a42146", "/armazenamento"],
  ["ssd-samsung-980-1tb-nvme-m-2-2280-mz-v8v1t0b-am-awin-115463-b125812fd45b", "/armazenamento"],
  ["smartphone-samsung-a26-5g-256gb-8gb-50mp-13mp-6-7-preto-awin-115463-fb94cbefee09", "/celulares"],
  ["placa-de-video-nvidia-gigabyte-geforce-rtx-4060-windforce-oc-8gb-gddr6-128-bits-gv-n4060wf2oc-8gd-awin-115463-e53a946888ed", "/componentes-de-computador"],
  // Same manufacturer code (WD102PURP).
  ["hd-desktop-western-digital-purple-pro-surveillance-3-5-10tb-sata3-7200rpm-512mb-wd102purp-85ccgy0-awin-115463-817d9a236003", `/produto/${publicProductSlug("hd-sata-surveillance-wd-purple-pro-10tb-267mb-s-7200-rpm-roxo-wd102purp-awin-17729-f82fd3a9f714")}`],
];
const destinations = new Map(REMOVED.flatMap(([id, destination]) => [[id, destination], [publicProductSlug(id), destination]] as const));

export const removedProductDestination = (slug: string) => destinations.get(slug) ?? null;

const removed = new Set(REMOVED_PRODUCT_HASHES.match(/.{12}/g));
/** True for a product deleted for good. Ask only after the catalog did not find it: it may have been recreated. */
export const isRemovedProduct = (slug: string) => removed.has(createHash("sha1").update(publicProductSlug(slug)).digest("hex").slice(0, 12));
