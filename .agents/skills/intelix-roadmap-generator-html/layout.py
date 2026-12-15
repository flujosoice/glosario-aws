"""Modelo de layout puro del roadmap (sin E/S, solo biblioteca estandar).

Recibe hitos ya normalizados (posicion horizontal como fraccion 0..1 de la linea de tiempo) y un
LayoutConfig validado, y devuelve un LayoutModel con rectangulos en pixeles. No lee archivos, no
imprime y no depende de pandas ni de jinja2, por lo que se prueba sin navegador.

Geometria: cada tarjeta es un rectangulo de tamano fijo (card_w_px x card_h_px) unido al eje por un
conector vertical; sobre el eje, junto al conector, va una etiqueta de fecha. La colocacion usa
primer ajuste (first-fit) por carriles en cada lado y comprueba cuerpo, conector y etiqueta contra
TODO lo ya colocado en ese lado.

Garantias: ningun par de rectangulos del mismo lado de tarjetas distintas se acerca a menos de
card_min_gap_px, ninguna tarjeta se omite y toda tarjeta queda dentro del track. Solo en el caso
patologico en que se agota max_track_px sin hueco se usan carriles extra o desplazamientos
horizontales (con advertencia) y, como ultimo recurso, se ensancha el track por encima del maximo.

El generador (generate_roadmap.py) usa build_layout como unica fuente de la geometria del HTML.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Iterator, Literal, Optional, Sequence

# Geometria fija del conector y la etiqueta (px).
CONNECTOR_W_PX = 2
LABEL_W_PX = 72
LABEL_H_PX = 18
LABEL_OFFSET_PX = 8        # separacion entre el eje y la etiqueta (mas que el medio grosor del eje)
LABEL_GAP_PX = 4           # separacion horizontal entre el conector y su etiqueta
CONNECTOR_BASE_PX = 32     # distancia del eje al cuerpo de la tarjeta en el carril 1
V_PAD_PX = 8               # margen vertical del contenedor
MAX_GROUPING_ITERATIONS = 8
PREFERRED_LANES = 2           # carriles por lado que se intentan antes de abrir el 3 (ensanchar primero)
POS_DECIMALS = 6           # dos hitos con la misma posicion redondeada comparten x

Side = Literal["above", "below"]

# Limites validados: nombre -> (minimo, maximo)
LIMITS = {
    "card_w_px": (80, 600),
    "card_h_px": (60, 600),
    "available_px": (320, 30000),
    "card_min_gap_px": (8, 64),
    "max_lanes_per_side": (1, 6),
    "name_max_lines": (1, 6),
    "max_track_px": (2000, 30000),
}


@dataclass(frozen=True)
class Rect:
    x: float
    y: float
    w: float
    h: float

    @property
    def right(self) -> float:
        return self.x + self.w

    @property
    def bottom(self) -> float:
        return self.y + self.h

    def intersects(self, other: "Rect", gap: float = 0.0) -> bool:
        """True si los rectangulos se solapan o quedan a menos de `gap` px. Bordes tocantes no solapan con gap 0."""
        return (
            self.x < other.right + gap
            and other.x < self.right + gap
            and self.y < other.bottom + gap
            and other.y < self.bottom + gap
        )


@dataclass(frozen=True)
class LayoutConfig:
    card_w_px: int = 186
    card_h_px: int = 168
    available_px: int = 1200           # ancho disponible: minimo del track
    card_min_gap_px: int = 16
    max_lanes_per_side: int = 3
    name_max_lines: int = 3
    group_close_milestones: bool = False  # por defecto solo se agrupan hitos de la misma fecha
    max_track_px: int = 12000

    def __post_init__(self) -> None:
        for nombre, (minimo, maximo) in LIMITS.items():
            valor = getattr(self, nombre)
            if isinstance(valor, bool) or not isinstance(valor, int):
                raise ValueError(f"{nombre} debe ser un entero")
            if not minimo <= valor <= maximo:
                raise ValueError(f"{nombre} fuera de rango [{minimo}, {maximo}]: {valor}")
        if not isinstance(self.group_close_milestones, bool):
            raise ValueError("group_close_milestones debe ser booleano")

    @property
    def edge_margin_px(self) -> int:
        """Distancia minima del centro de una tarjeta al borde del track: media tarjeta mas la separacion.

        Tambien deja sitio a la etiqueta de fecha, que va a la derecha del conector.
        """
        etiqueta = math.ceil(CONNECTOR_W_PX / 2 + LABEL_GAP_PX + LABEL_W_PX)
        return max(math.ceil(self.card_w_px / 2) + self.card_min_gap_px, etiqueta)

    @classmethod
    def validate(cls, **valores) -> tuple[dict, list[str]]:
        """Valida los valores sueltos: acota los numericos a LIMITS y descarta los de tipo incorrecto.

        Devuelve solo las claves validas (las descartadas quedan en su valor por defecto) y las advertencias.
        Es la unica logica de validacion de `layout`; el validador de configuracion del generador la reutiliza.
        """
        avisos: list[str] = []
        limpios: dict = {}
        for nombre, valor in valores.items():
            if nombre == "group_close_milestones":
                if isinstance(valor, bool):
                    limpios[nombre] = valor
                else:
                    avisos.append(f"layout.{nombre}: tipo incorrecto, se usa el valor por defecto")
                continue
            if nombre not in LIMITS:
                avisos.append(f"layout.{nombre}: clave desconocida")
                continue
            if isinstance(valor, bool) or not isinstance(valor, int):
                avisos.append(f"layout.{nombre}: tipo incorrecto, se usa el valor por defecto")
                continue
            minimo, maximo = LIMITS[nombre]
            acotado = max(minimo, min(maximo, valor))
            if acotado != valor:
                avisos.append(f"layout.{nombre}: {valor} fuera de rango [{minimo}, {maximo}], se usa {acotado}")
            limpios[nombre] = acotado
        return limpios, avisos

    @classmethod
    def clamped(cls, **valores) -> tuple["LayoutConfig", list[str]]:
        """Construye un LayoutConfig acotando los valores a sus limites; devuelve tambien las advertencias."""
        limpios, avisos = cls.validate(**valores)
        return cls(**limpios), avisos


@dataclass(frozen=True)
class LayoutMilestone:
    """Hito normalizado: `pos` es la fraccion 0..1 de la linea de tiempo."""
    id: str
    pos: float
    name: str = ""
    is_closing: bool = False


@dataclass(frozen=True)
class Card:
    """Tarjeta simple (un miembro) o compuesta (varios miembros con la misma x o cercanos)."""
    card_id: str
    members: tuple[str, ...]
    pos: float
    is_closing: bool = False


@dataclass(frozen=True)
class PlacedCard:
    card_id: str
    members: tuple[str, ...]
    x_center_px: float            # x real de la tarjeta y su conector
    x_anchor_px: float            # x de la fecha en la escala; difiere de x_center_px solo si hubo desplazamiento
    side: Side
    lane: int
    body: Rect
    connector: Rect
    label: Optional[Rect]


@dataclass
class LayoutModel:
    track_px: int
    cards: list[PlacedCard]
    lanes_above: int
    lanes_below: int
    container_height_px: int
    axis_y_px: float
    edge_margin_px: int
    warnings: list[str] = field(default_factory=list)


# --------------------------------------------------------------------------- agrupacion y track

def _clamp01(valor: float) -> float:
    return max(0.0, min(1.0, float(valor)))


def _pos_key(pos: float) -> float:
    return round(_clamp01(pos), POS_DECIMALS)


def _min_track_px(cfg: LayoutConfig) -> int:
    minimo = max(cfg.available_px, 2 * cfg.edge_margin_px + cfg.card_w_px)
    return min(minimo, cfg.max_track_px)


def compute_track_px(cards: Sequence[Card], cfg: LayoutConfig) -> int:
    """Ancho del track: crece con el numero de tarjetas y la capacidad de carriles; acotado por el minimo y max_track_px."""
    paso = cfg.card_w_px + cfg.card_min_gap_px
    columnas = math.ceil(len(cards) / (2 * cfg.max_lanes_per_side)) if cards else 0
    necesario = 2 * cfg.edge_margin_px + columnas * paso
    return int(max(_min_track_px(cfg), min(necesario, cfg.max_track_px)))


def _x_px(pos: float, track_px: float, cfg: LayoutConfig) -> float:
    margen = cfg.edge_margin_px
    return margen + _clamp01(pos) * (track_px - 2 * margen)


def _es_cierre(m: LayoutMilestone, flag_name: Optional[str]) -> bool:
    return m.is_closing or (flag_name is not None and m.name == flag_name)


def _tarjeta(miembros: list[LayoutMilestone]) -> Card:
    ids = tuple(m.id for m in miembros)
    posiciones = [_clamp01(m.pos) for m in miembros]
    pos = (min(posiciones) + max(posiciones)) / 2
    card_id = ids[0] if len(ids) == 1 else "grupo:" + ids[0]
    return Card(card_id=card_id, members=ids, pos=pos)


def group_milestones(
    ms: Sequence[LayoutMilestone],
    cfg: LayoutConfig,
    flag_name: Optional[str] = None,
    track_px: Optional[float] = None,
) -> list[Card]:
    """Agrupa hitos en tarjetas. Una sola pasada sobre un track dado.

    - Misma posicion: siempre una tarjeta compuesta.
    - group_close_milestones (False por defecto): tambien los que distan menos de card_w + gap px del miembro anterior.
    - El hito de cierre (is_closing o nombre == flag_name) nunca se agrupa.
    - Orden estable por (posicion, id): la entrada puede venir en cualquier orden.
    """
    ids = [m.id for m in ms]
    if len(set(ids)) != len(ids):
        raise ValueError("los identificadores de hito deben ser unicos")
    if track_px is None:
        track_px = compute_track_px([Card(m.id, (m.id,), _clamp01(m.pos)) for m in ms], cfg)

    cierres = [m for m in ms if _es_cierre(m, flag_name)]
    resto = sorted((m for m in ms if not _es_cierre(m, flag_name)), key=lambda m: (_pos_key(m.pos), m.id))
    umbral = cfg.card_w_px + cfg.card_min_gap_px

    grupos: list[list[LayoutMilestone]] = []
    for m in resto:
        if grupos:
            ultimo = grupos[-1][-1]
            misma_x = _pos_key(m.pos) == _pos_key(ultimo.pos)
            cerca = cfg.group_close_milestones and (
                _x_px(m.pos, track_px, cfg) - _x_px(ultimo.pos, track_px, cfg) < umbral
            )
            if misma_x or cerca:
                grupos[-1].append(m)
                continue
        grupos.append([m])

    tarjetas = [_tarjeta(g) for g in grupos]
    for m in cierres:
        tarjetas.append(Card(m.id, (m.id,), _clamp01(m.pos), is_closing=True))
    return sorted(tarjetas, key=lambda c: (c.pos, c.card_id))


def layout_groups(
    ms: Sequence[LayoutMilestone],
    cfg: LayoutConfig,
    flag_name: Optional[str] = None,
) -> tuple[list[Card], int, int]:
    """Itera agrupacion y track hasta un punto fijo (maximo MAX_GROUPING_ITERATIONS).

    Devuelve (tarjetas, track_px con el que se agrupo, iteraciones).
    """
    preliminares = [Card(m.id, (m.id,), _clamp01(m.pos)) for m in ms]
    usado = compute_track_px(preliminares, cfg)
    iteraciones = 0
    while iteraciones < MAX_GROUPING_ITERATIONS:
        iteraciones += 1
        tarjetas = group_milestones(ms, cfg, flag_name, usado)
        nuevo = compute_track_px(tarjetas, cfg)
        if nuevo == usado:
            return tarjetas, usado, iteraciones
        usado = nuevo
    return group_milestones(ms, cfg, flag_name, usado), usado, iteraciones


# --------------------------------------------------------------------------- colocacion

def _rects(xc: float, lane: int, cfg: LayoutConfig) -> tuple[Rect, Rect, Rect]:
    """Cuerpo, conector y etiqueta en coordenadas de lado: y = distancia al eje."""
    d0 = CONNECTOR_BASE_PX + (lane - 1) * (cfg.card_h_px + cfg.card_min_gap_px)
    cuerpo = Rect(xc - cfg.card_w_px / 2, d0, cfg.card_w_px, cfg.card_h_px)
    conector = Rect(xc - CONNECTOR_W_PX / 2, 0.0, CONNECTOR_W_PX, d0)
    # La etiqueta va al costado derecho del conector, nunca encima de el.
    etiqueta = Rect(xc + CONNECTOR_W_PX / 2 + LABEL_GAP_PX, LABEL_OFFSET_PX, LABEL_W_PX, LABEL_H_PX)
    return cuerpo, conector, etiqueta


def _offsets(maximo: int) -> Iterator[int]:
    yield 0
    for k in range(1, maximo + 1):
        yield k
        yield -k


@dataclass
class _Colocada:
    card: Card
    side: Side
    lane: int
    xc: float
    anchor: float
    rects: tuple[Rect, Rect, Rect]
    extra: bool = False


def _try_place(ordered: Sequence[Card], cfg: LayoutConfig, track: int, allow_extra: bool, lane_cap: Optional[int] = None):
    """Intenta colocar todas las tarjetas en un track dado.

    Sin allow_extra devuelve None si alguna no cabe en max_lanes_per_side. Con allow_extra siempre
    coloca todas. `lane_cap` limita los carriles de la fase normal (por defecto max_lanes_per_side).
    Devuelve (colocadas, ancho_necesario_px, advertencias).
    """
    tope = cfg.max_lanes_per_side if lane_cap is None else lane_cap
    gap = cfg.card_min_gap_px
    margen = cfg.edge_margin_px
    paso = cfg.card_w_px + gap
    ocupados: dict[str, list[Rect]] = {"above": [], "below": []}
    carriles = {"above": 0, "below": 0}
    colocadas: list[_Colocada] = []
    necesario = float(track)
    avisos: list[str] = []

    def cabe(side: str, rects: tuple[Rect, Rect, Rect]) -> bool:
        for otro in ocupados[side]:
            for r in rects:
                if r.intersects(otro, gap):
                    return False
        return True

    def registrar(card, side, lane, xc, anchor, rects, extra):
        ocupados[side].extend(rects)
        carriles[side] = max(carriles[side], lane)
        colocadas.append(_Colocada(card, side, lane, xc, anchor, rects, extra))

    for card in ordered:
        xc0 = _x_px(card.pos, track, cfg)
        # Lado preferido: el de menos carriles usados; con empate, arriba.
        lados = sorted(("above", "below"), key=lambda s: (carriles[s], 0 if s == "above" else 1))
        hecho = False
        for lane in range(1, tope + 1):
            rects = _rects(xc0, lane, cfg)
            for side in lados:
                if cabe(side, rects):
                    registrar(card, side, lane, xc0, xc0, rects, False)
                    hecho = True
                    break
            if hecho:
                break
        if hecho:
            continue
        if not allow_extra:
            return None

        # Track agotado: carriles extra y, si hace falta, desplazamiento horizontal.
        maximo_k = math.ceil(track / paso)
        for lane in range(1, cfg.max_lanes_per_side + len(ordered) + 2):
            for k in _offsets(maximo_k):
                if k == 0 and lane <= cfg.max_lanes_per_side:
                    continue
                xc = xc0 + k * paso
                if xc < margen or xc > track - margen:
                    continue
                rects = _rects(xc, lane, cfg)
                for side in lados:
                    if cabe(side, rects):
                        registrar(card, side, lane, xc, xc0, rects, True)
                        hecho = True
                        break
                if hecho:
                    break
            if hecho:
                break
        if hecho:
            continue

        # Ultimo recurso: a la derecha de todo lo colocado en el lado preferido (ensancha el track).
        side = lados[0]
        derecha = max((r.right for r in ocupados[side]), default=xc0 - cfg.card_w_px / 2 - gap)
        xc = derecha + gap + cfg.card_w_px / 2
        rects = _rects(xc, 1, cfg)
        registrar(card, side, 1, xc, xc0, rects, True)
        necesario = max(necesario, math.ceil(xc + margen))
        avisos.append(f"la tarjeta {card.card_id} no cabe ni con carriles extra: el track supera max_track_px")

    return colocadas, necesario, avisos


def _finish(colocadas: Sequence[_Colocada], track: int, necesario: float, cfg: LayoutConfig, avisos: list[str]) -> LayoutModel:
    track_final = int(max(track, math.ceil(necesario)))
    extent = {"above": 0.0, "below": 0.0}
    carriles = {"above": 0, "below": 0}
    for c in colocadas:
        extent[c.side] = max(extent[c.side], c.rects[0].bottom)
        carriles[c.side] = max(carriles[c.side], c.lane)
    axis_y = V_PAD_PX + extent["above"]
    altura = int(math.ceil(2 * V_PAD_PX + extent["above"] + extent["below"]))

    def absoluto(r: Rect, side: str) -> Rect:
        if side == "above":
            return Rect(r.x, axis_y - r.bottom, r.w, r.h)
        return Rect(r.x, axis_y + r.y, r.w, r.h)

    colocadas_ordenadas = sorted(colocadas, key=lambda c: (c.card.pos, c.card.card_id))
    tarjetas = []
    for c in colocadas_ordenadas:
        cuerpo, conector, etiqueta = (absoluto(r, c.side) for r in c.rects)
        tarjetas.append(PlacedCard(
            card_id=c.card.card_id, members=c.card.members, x_center_px=c.xc, x_anchor_px=c.anchor,
            side=c.side, lane=c.lane, body=cuerpo, connector=conector, label=etiqueta,
        ))
    return LayoutModel(
        track_px=track_final, cards=tarjetas, lanes_above=carriles["above"], lanes_below=carriles["below"],
        container_height_px=altura, axis_y_px=axis_y, edge_margin_px=cfg.edge_margin_px, warnings=avisos,
    )


def place_cards(cards: Sequence[Card], cfg: LayoutConfig, base_track_px: Optional[int] = None) -> LayoutModel:
    """Coloca las tarjetas por carriles con primer ajuste y devuelve el LayoutModel.

    Antes de abrir un carril mayor que PREFERRED_LANES se ensancha el track (hasta max_track_px).
    Si no hay hueco dentro de max_lanes_per_side se ensancha el track (de a una tarjeta) hasta
    max_track_px. Si aun asi no hay hueco, se usan carriles extra con advertencia: nunca se omite
    ni se solapa una tarjeta.
    """
    ordenadas = sorted(cards, key=lambda c: (c.pos, c.card_id))
    paso = cfg.card_w_px + cfg.card_min_gap_px
    inicio = compute_track_px(ordenadas, cfg) if base_track_px is None else int(base_track_px)
    track = max(_min_track_px(cfg), min(inicio, cfg.max_track_px))
    track0 = track

    # Fase 1: ensanchar antes de apilar. Con mas de PREFERRED_LANES carriles permitidos, primero se busca un
    # ancho (hasta max_track_px) donde todo quepa en PREFERRED_LANES por lado; solo si no existe se usa el carril 3 o mas.
    if cfg.max_lanes_per_side > PREFERRED_LANES:
        while True:
            resultado = _try_place(ordenadas, cfg, track, allow_extra=False, lane_cap=PREFERRED_LANES)
            if resultado is not None:
                colocadas, necesario, avisos = resultado
                return _finish(colocadas, track, necesario, cfg, avisos)
            if track >= cfg.max_track_px:
                break
            track = min(cfg.max_track_px, track + paso)
        track = track0

    while True:
        resultado = _try_place(ordenadas, cfg, track, allow_extra=False)
        if resultado is not None:
            colocadas, necesario, avisos = resultado
            return _finish(colocadas, track, necesario, cfg, avisos)
        if track >= cfg.max_track_px:
            break
        track = min(cfg.max_track_px, track + paso)

    colocadas, necesario, avisos = _try_place(ordenadas, cfg, track, allow_extra=True)
    extras = sorted(c.card.card_id for c in colocadas if c.extra)
    avisos = [
        "max_track_px agotado: " + str(len(extras)) + " tarjeta(s) usan carriles extra o desplazamiento ("
        + ", ".join(extras) + ")"
    ] + sorted(avisos)
    return _finish(colocadas, track, necesario, cfg, avisos)


def build_layout(
    ms: Sequence[LayoutMilestone],
    cfg: LayoutConfig,
    flag_name: Optional[str] = None,
) -> LayoutModel:
    """Agrupa (punto fijo) y coloca: el unico punto de entrada que necesita el generador."""
    tarjetas, track, _ = layout_groups(ms, cfg, flag_name)
    return place_cards(tarjetas, cfg, base_track_px=track)
