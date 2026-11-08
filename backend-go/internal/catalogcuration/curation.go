package catalogcuration

import (
	"comparacel/backend/internal/jscompat"
	"regexp"
	"strings"

	"golang.org/x/text/unicode/norm"
)

type Result struct {
	Eligible bool   `json:"eligible"`
	Category string `json:"category"`
	Reason   string `json:"reason"`
}

var excluded = regexp.MustCompile(`^(?:kit(?:s)? (?:de )?(?:reposicao|reparo|materiais)|peca(?:s)?\b|refil\b|filtro(?:s)?\b|escova(?:s)?\b|reservatorio\b|filamento\b|cartucho\b|toner\b|tinta\b|cabo(?:s)?\b|adaptador(?:es)?\b|abracadeira\b|conector\b|conversor\b|emenda\b|extensao\b|suporte\b|base\b|apoio\b|hub\b|dock\b|capa\b|pelicula\b|pulseira\b|carregador\b|power ?bank\b|bateria\b|pilha\b|mouse ?pad\b|tapete\b|mochila\b|bolsa\b|estojo\b|maleta\b|case\b|pasta termica\b|ventoinha\b|fan\b|kit (?:fan|ventoinha|cabo)\b|protetor (?:contra|de)\b|filtro de linha\b|regua\b|tomada\b|plug\b|ring light\b|tripe\b|gift ?card\b|cartao presente\b|vale.presente\b|antivirus\b|licenca\b|windows\b|microsoft (?:office|365)\b|coreldraw\b|album\b|figurinha\b)`)
var other = regexp.MustCompile(`^(?:mini adaptador|organizador de cabos|patch (?:cord|panel)|pdu\b|plate\b|caneta\b|folha de textura|iluminacao\b|luminaria\b|key light|injetor\b|dispositivo (?:contra surtos|protetor)|protetor eletronico|mesa (?:de apoio|multivisao)|cooler fan|controladora gamer para cooler|tela de monitoramento|kit com \d+ (?:fans?|ventoinhas?)|mcafee\b)`)
var glasses = regexp.MustCompile(`^oculos `)
var vr = regexp.MustCompile(`^oculos vr\b`)

type rule struct {
	pattern  *regexp.Regexp
	category string
}

func r(pattern, category string) rule { return rule{regexp.MustCompile(pattern), category} }

var rules = []rule{
	r(`^(?:apple watch|smart ?watch|relogio inteligente)\b`, "smartwatches"),
	r(`^(?:fone(?:s)?(?: de ouvido)?|headset|headphone|earphone)\b`, "fones-de-ouvido"),
	r(`^(?:memoria(?: ram)?|processador|placa[ -]mae|placa de video|fonte(?: de alimentacao)?|air cooler|water ?cooler|gabinete)\b`, "componentes-de-computador"),
	r(`^(?:ssd|hd(?: externo| interno)?|disco rigido|cartao (?:de memoria|micro ?sd|samsung|sandisk)|micro ?sd|storage|pen ?drive|armazenamento)\b`, "armazenamento"),
	r(`^(?:notebook|macbook|laptop)\b`, "notebooks"), r(`^(?:ipad|tablet|kindle)\b`, "tablets"), r(`^(?:smartphone|celular|iphone)\b`, "celulares"),
	r(`^(?:smart tv|tv|televisao|televisor)\b`, "televisoes"), r(`^(?:monitor)\b`, "monitores"), r(`^(?:impressora|multifuncional|scanner)\b`, "impressoras"),
	r(`^(?:mini pc|pc gamer|computador|desktop|all.in.one|imac|mac mini|mac studio)\b`, "computadores"), r(`^(?:aspirador|robo aspirador)\b`, "aspirador-de-po"),
	r(`^(?:cafeteira|maquina de cafe)\b`, "cafeteiras"), r(`^(?:geladeira|refrigerador)\b`, "geladeiras"), r(`^ar[ -]condicionado\b`, "ar-condicionado"),
	r(`^(?:maquina de lavar|lavadora|lava e seca)\b`, "maquinas-de-lavar"), r(`^(?:fogao|cooktop)\b`, "fogoes"), r(`^(?:forno )?micro[ -]ondas\b`, "micro-ondas"), r(`^liquidificador\b`, "liquidificador"),
	r(`^(?:caixa de som|soundbar|home theater|microfone|projetor|receiver|amplificador|echo (?:dot|show|pop|studio)|toca discos|vitrola|torre de som)\b`, "audio-e-video"),
	r(`^(?:roteador|access point|switch|repetidor|modem|sistema (?:wi.fi|mesh))\b`, "rede-e-conectividade"), r(`^(?:camera|webcam|drone)\b`, "cameras-e-drones"),
	r(`^(?:mouse|teclado|mesa digitalizadora|combo teclado|kit (?:teclado|mouse|multi teclado|gamer))\b`, "perifericos"), r(`^(?:cadeira|mesa (?:gamer|de escritorio))\b`, "escritorio-e-cadeiras"),
	r(`^(?:console|videogame|playstation [345]|nintendo switch|xbox series|controle|joystick|volante)\b`, "consoles-e-controles"), r(`^(?:nobreak|estabilizador)\b`, "energia-e-protecao"),
}

func Curate(name, category string, strict bool) Result {
	title := jscompat.Trim(strings.ToLower(strings.Map(func(ch rune) rune {
		if ch >= 0x300 && ch <= 0x36f {
			return -1
		}
		return ch
	}, norm.NFD.String(name))))
	if excluded.MatchString(title) || other.MatchString(title) || glasses.MatchString(title) && !vr.MatchString(title) || category == "software-e-servicos" {
		return Result{false, category, "Acessório simples, consumível ou conteúdo digital fora do recorte do comparador."}
	}
	for _, rule := range rules {
		if rule.pattern.MatchString(title) {
			return Result{true, rule.category, "Tipo de produto identificado pelo item principal do título."}
		}
	}
	if strict || category == "games-e-acessorios" || category == "informatica-e-acessorios" {
		return Result{false, category, "Item sem tipo de aparelho comparável identificado; manter fora da vitrine até revisão."}
	}
	return Result{true, category, "Mantida a categoria editorial existente."}
}
