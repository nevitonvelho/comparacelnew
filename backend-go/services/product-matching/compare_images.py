"""Bounded product matching with RapidFuzz and normalized 32x32 RGB images.

Image decoding/EXIF/cropping uses the application's existing sharp library.
Only small RGB thumbnails enter this Python process; no URLs or network access.
The similarity is supporting evidence, never an identity probability.
"""
import base64
import json
import re
import resource
import statistics
import sys


def compare(left, right):
    if len(left) != 3072 or len(right) != 3072:
        raise ValueError("Expected two 32x32 RGB thumbnails")
    informative = statistics.pvariance(left) > 150 and statistics.pvariance(right) > 150
    similarity = 1 - sum(abs(a - b) for a, b in zip(left, right)) / (3072 * 255)
    return {"method": "normalized_pixels_v1", "similarity": round(similarity, 4), "informative": informative}


def opensearch_query(payload):
    # OpenSearch retrieves candidates; its score is not an identity probability.
    return {"size": max(1, min(100, int(payload.get("limit", 50)))), "_source": False,
            "track_total_hits": False, "timeout": "1500ms",
            "query": {"multi_match": {"query": payload["title"][:300],
                      "fields": ["name^5", "features"], "minimum_should_match": "35%"}}}


from pathlib import Path
sys.path.insert(0, str(Path(__file__).with_name("vendor")))


def canonical_models(identity):
    ignored = r"^(?:audio|led|aoc|tela|hdr|hdmi|usb|wifi|bluetooth|series|watch|polegadas|pol|fullhd|smart|r|ac|ax|be)\d+$"
    result = set()
    for model in identity["models"]:
        key = re.sub(r"[^a-z0-9]", "", model)
        if re.fullmatch(ignored, key) or re.fullmatch(r"\d+x\d+", key) or re.fullmatch(r"\d+(?:gb|tb|mb|mm|cm|pol|in|hz|w|v)", key):
            continue
        if ((len(key) >= 2 and any(c.isalpha() for c in key) and any(c.isdigit() for c in key)) or (len(key) >= 5 and model in identity["explicit_models"] and not any(w in model.split() for w in ["watch", "gps", "smart", "generico"]))):
            result.add(key)
    return result


def models_equal(left, right):
    if left == right:
        return True
    short, long = sorted([left, right], key=len)
    return len(short) >= 6 and long.startswith(short) and long[len(short):] in {"78", "78g", "br"}


def canonical_attributes(identity):
    attrs = {k: list(v) for k, v in identity["attributes"].items()}
    title = identity["title"]
    color_aliases = {"prateado": "prata", "prateada": "prata", "silver": "prata", "black": "preto", "white": "branco", "gold": "dourado", "dourada": "dourado"}
    if attrs.get("color"):
        attrs["color"] = sorted({color_aliases.get(v, v) for v in attrs["color"]})
    title_colors = set(re.findall(r"\b(preto|preta|branco|branca|azul|rosa|prata|prateado|vermelho|vermelha|laranja|verde|dourado|roxo)\b", title))
    if not attrs.get("color") and title_colors:
        attrs["color"] = sorted({{"preta":"preto", "branca":"branco", "vermelha":"vermelho", **color_aliases}.get(v,v) for v in title_colors})
    tv = bool(re.search(r"\b(tv|televisor|monitor)\b", title))
    if tv:
        size = re.search(r"\b(\d{2,3})\s*(?:polegadas?|pol)\b", title)
        if not size:
            size = re.search(r"\b(?:tv|televisor|monitor)(?:\s+[a-z]+){0,4}\s+(\d{2,3})\b", title)
        if size and 10 <= int(size[1]) <= 120:
            attrs["size"] = [size[1] + "in"]
    voltage = attrs.get("voltage", [])
    numeric = [int(v) for v in voltage if v.isdigit()]
    if "bivolt" in voltage or (numeric and min(numeric) <= 127 and max(numeric) >= 220):
        attrs["voltage"] = ["bivolt"]
    else:
        attrs["voltage"] = sorted({"127" if v in {"110", "115", "120", "127"} else "220" if v in {"220", "230", "240"} else v for v in voltage})
    # Case diameter and display diagonal are independent watch measurements.
    if "watch" in title and attrs.get("size"):
        case = [v for v in attrs["size"] if v.endswith("mm")]
        if case:
            attrs["size"] = case
    return attrs


def compare_offer(payload):
    expected, actual = payload["expected"], payload["actual"]
    result = payload["baseline"]
    brand = actual["brand"]
    if not brand and expected["brand"] and " " + expected["brand"] + " " in " " + actual["title"] + " ":
        brand = expected["brand"]
    same_brand = bool(expected["brand"]) and brand == expected["brand"]
    stop = set("a o de da do das dos e com para sem novo nova produto original promocao melhor smart inverter split hi wall ar condicionado tv wi fi wifi hdr10 usb hdmi so btu btus volts branco branca preto preta".split())
    def words(title):
        return {w for w in title.split() if len(w) > 1 and w not in stop and not re.fullmatch(r"\d+(?:gb|tb|mb|mbps|ghz|hz|w|v|kg|l|btu|btus)?", w)}
    left, right = words(expected["title"]), words(actual["title"])
    shared = left & right
    coverage = len(shared) / max(1, min(len(left), len(right)))
    overlap = len(shared) / max(1, len(left | right))
    left_models, right_models = canonical_models(expected), canonical_models(actual)
    same_model = any(models_equal(a, b) and min(len(a), len(b)) >= 4 for a in left_models for b in right_models)
    # Named models such as Passione may be omitted from the structured model field.
    for source, dest in [(expected, actual), (actual, expected)]:
        for model in source["explicit_models"]:
            if model in source["models"] and re.sub(r"[^a-z0-9]", "", model) in canonical_models(source) and (" " + model + " ") in (" " + dest["title"] + " "):
                same_model = True
    # A port count such as USB 1.0x2 is not a manufacturer model. When a
    # compound SKU contains a named family, require that family in the title
    # if the other shop did not supply a reliable model code.
    model_words = set()
    generic_model_words = set("gamer dark white black snow smart notebook desktop tower series model modelo aspire ryzen intel core".split())
    family_models = set(expected["explicit_models"]) | {model for model in expected["models"] if len(model.split()) >= 3}
    for model in family_models:
        if any(c.isdigit() for c in model):
            model_words.update(word for word in model.split() if word.isalpha() and len(word) >= 5 and word not in generic_model_words and word in expected["title"].split())
    named_family_match = bool(model_words and model_words.intersection(actual["title"].split()))
    if named_family_match and not right_models and len(shared) >= 3 and coverage >= .6:
        same_model = True
    missing_named_family = bool(model_words and not right_models and not named_family_match)
    a_attrs, b_attrs = canonical_attributes(expected), canonical_attributes(actual)
    if same_model and not re.search(r"\b(?:iphone|galaxy|watch|ipad)\b", expected["title"]):
        a_attrs.pop("version", None)
        b_attrs.pop("version", None)
    conflicts = [r for r in result["conflicts"] if not r.startswith("Variante divergente:") and r not in ["Códigos/modelos informados no anúncio são diferentes", "Modelo informado pelo fabricante é diferente"]]
    normalizations = []
    fields = ["storage", "ram", "color", "voltage", "size", "capacity", "version", "cooling_btu"]
    tv = bool(re.search(r"\b(tv|televisor|monitor)\b", expected["title"]))
    for field in fields:
        a, b = set(a_attrs.get(field, [])), set(b_attrs.get(field, []))
        if a and b and a != b:
            # TV casing/bezel descriptions differ between shops, not the SKU.
            neutral_tv_color = field == "color" and tv and same_model and a | b <= {"preto", "cinza", "grafite"} and not re.search(r"\b(preto|cinza|grafite)\b", expected["title"] + " " + actual["title"])
            if neutral_tv_color:
                normalizations.append("Cor de acabamento divergente na ficha da mesma TV; SKU exato preservado")
            else:
                conflicts.append("Variante divergente: " + field)
        if a_attrs.get(field) != expected["attributes"].get(field) or b_attrs.get(field) != actual["attributes"].get(field):
            normalizations.append("Atributo normalizado por contexto: " + field)
    if left_models and right_models and not any(models_equal(a, b) for a in left_models for b in right_models):
        conflicts.append("Códigos/modelos informados no anúncio são diferentes")
    for pattern in [r"\biphone\s+(\d+)", r"\bgalaxy\s+([asz]\d+)", r"\bwatch\s+(?:series\s+)?(\d+)"]:
        a, b = re.search(pattern, expected["title"]), re.search(pattern, actual["title"])
        if a and b and a[1] != b[1]:
            conflicts.append("Geração do produto é diferente")
    if "watch" in expected["title"] and "pulseira" in expected["title"] and "pulseira" in actual["title"]:
        bands = [t.split("pulseira", 1)[1] for t in [expected["title"], actual["title"]]]
        for choices in [{"loop", "milanesa", "magnetica"}, {"ameixa", "blush", "denim", "preto", "azul"}]:
            a, b = set(bands[0].split()) & choices, set(bands[1].split()) & choices
            if a and b and a != b:
                conflicts.append("Variante divergente: pulseira")
    from rapidfuzz import fuzz
    clean_left, clean_right = " ".join(sorted(left)), " ".join(sorted(right))
    token_score = fuzz.token_set_ratio(clean_left, clean_right)
    order_score = fuzz.token_sort_ratio(clean_left, clean_right)
    title_ok = len(shared) >= 3 and coverage >= max(.6, min(.95, payload["title_threshold"])) and overlap >= .4
    fuzzy_ok = len(shared) >= 3 and coverage >= .65 and overlap >= .35 and token_score >= 92 and order_score >= 65
    result["conflicts"] = list(dict.fromkeys(conflicts))
    proof = not conflicts and not missing_named_family and same_brand and (same_model or title_ok or fuzzy_ok or result["proof"])
    attributes = sum(bool(a_attrs.get(k)) and a_attrs.get(k) == b_attrs.get(k) for k in fields)
    result["fuzzy"] = {"library": "RapidFuzz", "token_set": round(token_score, 2), "token_sort": round(order_score, 2), "score_type": "text_similarity_not_identity_confidence"}
    result["normalizations"] = normalizations
    result["normalized_attributes"] = [a_attrs, b_attrs]
    result["reasons"].extend(normalizations)
    visual = payload.get("visual")
    if missing_named_family:
        result["reasons"].append("Nome da família do modelo não confirmado no anúncio")
    visual_proof = bool(not proof and not missing_named_family and not result["conflicts"] and same_brand and visual
                       and visual.get("method") == "normalized_pixels_v1" and visual.get("informative") is True
                       and visual.get("similarity", 0) >= max(.95, payload["visual_threshold"])
                       and attributes >= 2 and len(shared) >= 2 and coverage >= .6 and overlap >= .3)
    if visual:
        result["visual"] = visual
        result["reasons"].append("Comparação visual é evidência auxiliar, não probabilidade de identidade")
    if proof or visual_proof:
        result["score"] = max(80, min(100, int(65 + 25 * coverage + (10 if same_model else 0) + .5)))
        result["method"] = "offer_brand_attributes_image" if visual_proof else ("offer_brand_model" if same_model else "offer_brand_title")
        result["reasons"].append("Fotos normalizadas, fabricante e características coincidem" if visual_proof else "Oferta: fabricante e modelo ou título compatíveis com a ficha escolhida")
        result["reasons"].append("Campos ausentes não foram tratados como divergência")
    elif result["conflicts"]:
        result["score"] = 0
    result.update(proof=bool(proof or visual_proof), offer_title_coverage=round(coverage, 4), engine="python_rapidfuzz_v2")
    return result


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_CPU, (1, 1))
    resource.setrlimit(resource.RLIMIT_AS, (64 * 1024 * 1024, 64 * 1024 * 1024))
    payload = json.loads(sys.stdin.buffer.read(128000))
    action = payload.get("action", "images")
    if action == "offer":
        result = compare_offer(payload)
    elif action == "search_query":
        result = opensearch_query(payload)
    elif action == "images":
        result = compare(base64.b64decode(payload["left"], validate=True), base64.b64decode(payload["right"], validate=True))
    else:
        raise ValueError("Unknown action")
    print(json.dumps(result, ensure_ascii=False))
