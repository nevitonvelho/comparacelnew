import Image from "@/ui/image";

const logos: Record<string, string> = {
  mercadolivre: "mercadolivre",
  amazon: "amazon",
  amazonbrasil: "amazon",
  amazoncombr: "amazon",
  kabum: "kabum",
  gigantec: "gigantec",
  gigantecbr: "gigantec",
  lojasbenoit: "benoit",
  benoit: "benoit",
  arno: "arno",
  shopee: "shopee",
  magalu: "magalu",
  magazineluiza: "magalu",
  magazinevoce: "magalu",
  parceiromagalu: "magalu",
};

export function StoreIdentity({ name }: { name: string }) {
  const key = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const logo = logos[key];
  const wide = logo === "kabum" || logo === "magalu" || logo === "benoit" || logo === "arno" || logo === "gigantec";
  return <span className="store-identity">{logo && <span className={`store-logo store-logo-${logo}`}><Image src={`/brand/stores/${logo}.svg`} width={wide ? 96 : 44} height={44} alt="" /></span>}<span>{name}</span></span>;
}
