#!/usr/bin/env python3
"""
Generador de Roadmap de Proyecto en HTML - Skill INTELIX
Cumple con directivas de seguridad baseline y estándares corporativos
"""

import os
import sys
import copy
import json
import base64
import argparse
from pathlib import Path
import datetime
import math
import re
import unicodedata
from dataclasses import dataclass
from typing import Dict, Iterable, List, Any, Optional, Sequence, Tuple
import pandas as pd
from jinja2 import Environment, FileSystemLoader, select_autoescape
from markupsafe import Markup
import html

# layout.py vive junto a este script (sin E/S, sin dependencias): aporta la geometria por defecto.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import layout as layout_geometry  # noqa: E402

# ============================================================================
# CONFIGURACIÓN Y VALIDACIÓN DE SEGURIDAD
# ============================================================================

class SecurityValidator:
    """Validador de seguridad conforme a directiva seguridad-baseline.md"""
    
    # Longitud maxima defensiva para campos de texto (evita payloads gigantes)
    MAX_TEXT_LENGTH = 2000

    @staticmethod
    def sanitize_html(text: Any) -> str:
        """Normaliza y sanea texto de entrada - Control de seguridad.

        Estrategia de defensa contra XSS (seguridad-baseline.md):
        - Se descartan valores nulos/NaN.
        - Se remueven caracteres de control (incluye NUL y escapes ANSI) que
          podrian usarse para inyeccion o corromper el HTML.
        - Se limita la longitud para prevenir payloads abusivos.
        - El escape HTML final lo aplica UNA sola vez el autoescape de Jinja2
          en el contexto correcto (texto vs atributo). No se hace doble escape
          aqui para no mostrar entidades dobles como '&amp;gt;' al usuario.
        """
        if text is None or (hasattr(text, '__str__') and str(text).lower() in ['nan', 'nat', 'none', 'null']):
            return ''

        value = str(text)

        # Remover caracteres de control (0x00-0x1F y 0x7F) excepto tab/newline
        value = ''.join(
            ch for ch in value
            if ch in ('\t', '\n', '\r') or ord(ch) >= 32 and ord(ch) != 127
        )

        # Limitar longitud
        if len(value) > SecurityValidator.MAX_TEXT_LENGTH:
            value = value[:SecurityValidator.MAX_TEXT_LENGTH] + '…'

        return value.strip()
    
    @staticmethod
    def validate_file_path(path: str) -> bool:
        """Valida ruta de archivo para prevenir path traversal"""
        normalized = os.path.normpath(path)
        return not os.path.isabs(normalized) and '..' not in normalized

    @staticmethod
    def safe_filename_slug(text: Any, max_len: int = 60) -> str:
        """Convierte un texto en un fragmento seguro para nombre de archivo.

        Control de seguridad: elimina separadores de ruta, caracteres de
        control y cualquier caracter no alfanumerico (previene path traversal
        e inyeccion via nombre de archivo). Colapsa espacios en guiones.
        """
        import re
        import unicodedata

        if text is None:
            return ''
        value = str(text).strip()
        # Normalizar acentos -> ASCII (Diseño -> Diseno)
        value = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode('ascii')
        # Reemplazar cualquier caracter no permitido por guion
        value = re.sub(r'[^A-Za-z0-9]+', '-', value)
        # Colapsar y recortar guiones
        value = re.sub(r'-{2,}', '-', value).strip('-')
        if len(value) > max_len:
            value = value[:max_len].rstrip('-')
        return value
    
    @staticmethod
    def validate_percentage(value: Any) -> float:
        """Valida porcentajes (0-100)"""
        try:
            val = float(value)
            if 0 <= val <= 100:
                return val
            return max(0, min(100, val))
        except (ValueError, TypeError):
            return 0.0
    
    @staticmethod
    def validate_date(date_value: Any) -> Optional[datetime.datetime]:
        """Valida fecha - maneja strings, Timestamp pandas, datetime objetos"""
        if date_value is None:
            return None
        
        # Si ya es datetime.datetime
        if isinstance(date_value, datetime.datetime):
            return date_value
        
        # Si es pandas Timestamp
        if hasattr(date_value, 'to_pydatetime'):
            return date_value.to_pydatetime()
        
        # Si es string
        if isinstance(date_value, str):
            try:
                # Try ISO format first
                return datetime.datetime.fromisoformat(date_value.replace('Z', '+00:00'))
            except ValueError:
                try:
                    # Try DD/MM/YYYY
                    return datetime.datetime.strptime(date_value, '%d/%m/%Y')
                except ValueError:
                    try:
                        # Try DD-MM-YYYY
                        return datetime.datetime.strptime(date_value, '%d-%m-%Y')
                    except ValueError:
                        return None
        
        return None

# ============================================================================
# MODELOS DE DATOS
# ============================================================================

# ----------------------------------------------------------------------------
# Catalogo de estados
# ----------------------------------------------------------------------------

COLOR_PATTERN = re.compile(r'#[0-9a-fA-F]{6}')
STATE_KEY_PATTERN = re.compile(r'[a-z][a-z0-9-]{0,30}')
MIN_CONTRAST = 3.0
MAX_STATE_NAME = 40
TEXT_VARIATION = '\ufe0e'    # selector de variacion de texto
EMOJI_VARIATION = '\ufe0f'   # selector de variacion emoji (no se admite)
# Glifos con variante emoji: se fuerzan a presentacion de texto con U+FE0E.
EMOJI_VARIANT_GLYPHS = frozenset('\u2699\u2716\u2714\u26a0\u23f8')
FALLBACK_STATE_KEY = 'sin-clasificar'
# Estados que dominan una tarjeta compuesta (en este orden de prioridad del catalogo).
DOMINANT_STATE_KEYS = ('bloqueado', 'en-pausa')
# Severidad de "Puntos de atencion" para estados con attention y sin texto de riesgo.
ATTENTION_SEVERITY = {'bloqueado': 'high', 'en-pausa': 'medium'}
# Clases CSS historicas de la leyenda para los tres estados originales.
LEGEND_CLASSES = {'finalizada': 'completed', 'en-progreso': 'in-progress', 'sin-iniciar': 'not-started'}
# Claves de `colors` (configuracion previa al catalogo) que pintan los tres estados originales.
LEGACY_COLOR_KEYS = {'finalizada': 'completed', 'en-progreso': 'in_progress', 'sin-iniciar': 'not_started'}
# Marcas del tracker -> clave de estado (None = el hito se excluye).
TRACKER_MARKS = {
    '\u2705': 'finalizada',
    '\U0001F504': 'en-progreso',
    '\U0001F7E1': 'en-progreso',
    '\U0001F527': 'en-progreso',
    '\u2b1c': 'sin-iniciar',
    '\u23ed': None,
}
REPAIR_MARK = '\U0001F527'
# Campos que admite la definicion de un estado en `states`.
STATE_FIELDS = frozenset({'name', 'synonyms', 'icon', 'icon_alt', 'color', 'priority', 'counts_as_pending',
                          'attention'})

DEFAULT_STATES: Tuple[Dict[str, Any], ...] = (
    {'key': 'finalizada', 'name': 'Finalizada', 'icon': '\u2713', 'color': '#28a745', 'priority': 5,
     'counts_as_pending': False, 'attention': False,
     'synonyms': ('finalizada', 'finalizado', 'completada', 'completado', 'terminada', 'terminado',
                  'done', 'completed')},
    {'key': 'en-progreso', 'name': 'En Progreso', 'icon': '\u2699', 'color': '#17a2b8', 'priority': 3,
     'counts_as_pending': True, 'attention': False,
     'synonyms': ('en progreso', 'progreso', 'en curso', 'in progress', 'progress')},
    {'key': 'sin-iniciar', 'name': 'Sin Iniciar', 'icon': '\u25cf', 'color': '#64748b', 'priority': 4,
     'counts_as_pending': True, 'attention': False,
     'synonyms': ('sin iniciar', 'pendiente', 'no iniciada', 'no iniciado', 'not started', 'pending')},
    {'key': 'bloqueado', 'name': 'Bloqueado', 'icon': '\u2715', 'color': '#dc3545', 'priority': 0,
     'counts_as_pending': True, 'attention': True,
     'synonyms': ('bloqueado', 'bloqueada', 'bloqueo', 'blocked')},
    {'key': 'en-pausa', 'name': 'En Pausa', 'icon': '\u275a\u275a', 'icon_alt': '\u2161', 'color': '#d97706',
     'priority': 1, 'counts_as_pending': True, 'attention': True,
     'synonyms': ('en pausa', 'pausa', 'pausado', 'pausada', 'paused', 'on hold')},
    {'key': FALLBACK_STATE_KEY, 'name': 'Sin clasificar', 'icon': '?', 'color': '#6b7280', 'priority': 2,
     'counts_as_pending': True, 'attention': True, 'synonyms': ()},
)


@dataclass(frozen=True)
class StateDef:
    """Definicion de un estado del catalogo."""
    key: str                      # identificador interno estable (tambien clase CSS)
    name: str                     # nombre visible
    synonyms: Tuple[str, ...]     # valores aceptados en el Excel (comparacion normalizada)
    icon: str                     # glifo Unicode de texto plano
    color: str                    # #RRGGBB
    priority: int                 # menor = domina al agregar
    counts_as_pending: bool       # cuenta como pendiente en metricas
    attention: bool               # entra a "Puntos de atencion" automaticamente
    icon_alt: str = ''            # glifo alternativo si la fuente no tiene el principal

    @property
    def legend_class(self) -> str:
        return LEGEND_CLASSES.get(self.key, self.key)


def normalize_text(value: Any) -> str:
    """Normaliza para comparar: sin acentos, minusculas, separadores colapsados."""
    text = unicodedata.normalize('NFKD', str(value))
    text = ''.join(ch for ch in text if not unicodedata.combining(ch))
    text = text.casefold().replace('_', ' ').replace('-', ' ')
    return ' '.join(text.split())


def text_glyph(icon: str) -> str:
    """Fuerza presentacion de texto: quita U+FE0F y agrega U+FE0E a glifos con variante emoji."""
    out = []
    for ch in icon.replace(EMOJI_VARIATION, '').replace(TEXT_VARIATION, ''):
        out.append(ch)
        if ch in EMOJI_VARIANT_GLYPHS:
            out.append(TEXT_VARIATION)
    return ''.join(out)


def contrast_ratio(color: str) -> float:
    """Contraste WCAG 2.x del blanco (#FFFFFF) sobre el color de relleno #RRGGBB."""
    channels = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
    return 1.05 / (luminance + 0.05)


class StateCatalog:
    """Estados disponibles, indice de nombres/sinonimos y advertencias del informe."""

    def __init__(self, states: Sequence[StateDef]):
        self.states: List[StateDef] = list(states)
        self.warnings: List[str] = []
        self._by_key = {s.key: s for s in self.states}
        self._index: Dict[str, StateDef] = {}
        for state in self.states:
            for label in (state.name,) + tuple(state.synonyms):
                self._index.setdefault(normalize_text(label), state)

    @property
    def fallback(self) -> StateDef:
        return self._by_key[FALLBACK_STATE_KEY]

    def get(self, key: str) -> Optional[StateDef]:
        return self._by_key.get(key)

    def find(self, text: str) -> Optional[StateDef]:
        return self._index.get(normalize_text(text))

    def warn(self, message: str) -> None:
        """Registra una advertencia (una vez) para la consola y el informe HTML."""
        if message in self.warnings:
            return
        self.warnings.append(message)
        print("Advertencia: " + message)


def _short(value: Any, limit: int = MAX_STATE_NAME) -> str:
    text = ' '.join(SecurityValidator.sanitize_html(value).split())
    return text if len(text) <= limit else text[:limit] + '...'


def build_state_catalog(config: Optional[Dict[str, Any]]) -> StateCatalog:
    """Construye el catalogo: valores por defecto fusionados con `states` y `colors` de la configuracion.

    - `states` es un dict {clave: definicion parcial}; las claves existentes se fusionan campo a campo
      (los sinonimos se suman) y las claves nuevas crean estados adicionales.
    - Colores invalidos vuelven al valor por defecto; contraste < 3:1 genera advertencia.
    """
    config = config if isinstance(config, dict) else {}
    notes: List[str] = []
    merged: Dict[str, Dict[str, Any]] = {d['key']: dict(d) for d in DEFAULT_STATES}
    default_colors = {k: v['color'] for k, v in merged.items()}

    legacy = config.get('colors') if isinstance(config.get('colors'), dict) else {}
    for key, legacy_key in LEGACY_COLOR_KEYS.items():
        if legacy.get(legacy_key) is not None:
            merged[key]['color'] = legacy[legacy_key]

    user_states = config.get('states')
    if user_states is not None and not isinstance(user_states, dict):
        notes.append("La clave 'states' debe ser un objeto; se usa el catalogo por defecto")
        user_states = {}
    allowed = STATE_FIELDS
    for raw_key, definition in (user_states or {}).items():
        if str(raw_key).startswith('_'):
            continue  # nota del archivo de configuracion
        key = str(raw_key).strip().lower()
        if not STATE_KEY_PATTERN.fullmatch(key):
            notes.append(f"Clave de estado no valida '{_short(raw_key)}' (use minusculas, digitos y guiones); se ignora")
            continue
        if not isinstance(definition, dict):
            notes.append(f"La definicion del estado '{key}' debe ser un objeto; se ignora")
            continue
        if key not in merged:
            merged[key] = {'key': key, 'name': key.replace('-', ' ').title(), 'icon': '\u25cf',
                           'color': '#64748b', 'priority': 50, 'counts_as_pending': True,
                           'attention': False, 'synonyms': ()}
            default_colors[key] = '#64748b'
        target = merged[key]
        for field, value in definition.items():
            if field not in allowed:
                notes.append(f"Campo desconocido '{_short(field)}' en el estado '{key}'; se ignora")
            elif field == 'name':
                name = _short(value) if isinstance(value, str) else ''
                if name:
                    target['name'] = name
                else:
                    notes.append(f"Estado '{key}': name debe ser texto no vacio")
            elif field == 'synonyms':
                if isinstance(value, list) and all(isinstance(s, str) for s in value):
                    target['synonyms'] = tuple(target['synonyms']) + tuple(_short(s) for s in value if s.strip())
                else:
                    notes.append(f"Estado '{key}': synonyms debe ser una lista de textos")
            elif field in ('icon', 'icon_alt'):
                if isinstance(value, str) and 0 < len(value.strip()) <= 4:
                    target[field] = value.strip()
                else:
                    notes.append(f"Estado '{key}': {field} debe ser un glifo corto; se usa el valor por defecto")
            elif field == 'color':
                target['color'] = value
            elif field == 'priority':
                if isinstance(value, int) and not isinstance(value, bool):
                    target['priority'] = value
                else:
                    notes.append(f"Estado '{key}': priority debe ser entero; se usa el valor por defecto")
            else:  # counts_as_pending, attention
                if isinstance(value, bool):
                    target[field] = value
                else:
                    notes.append(f"Estado '{key}': {field} debe ser true o false; se usa el valor por defecto")

    states: List[StateDef] = []
    for key, data in merged.items():
        color = data['color']
        if not (isinstance(color, str) and COLOR_PATTERN.fullmatch(color)):
            notes.append(f"Estado '{data['name']}': color no valido, se usa {default_colors[key]} (formato #RRGGBB)")
            color = default_colors[key]
        color = color.lower()
        ratio = contrast_ratio(color)
        if ratio < MIN_CONTRAST:
            notes.append(f"Estado '{data['name']}': el contraste del glifo blanco sobre {color} es "
                         f"{ratio:.2f}:1, inferior a 3:1")
        states.append(StateDef(
            key=key, name=data['name'], synonyms=tuple(data['synonyms']), icon=text_glyph(data['icon']),
            color=color, priority=data['priority'], counts_as_pending=data['counts_as_pending'],
            attention=data['attention'], icon_alt=text_glyph(data.get('icon_alt', ''))))

    catalog = StateCatalog(states)
    for note in notes:
        catalog.warn(note)
    return catalog


def derive_state(progress: Optional[float], catalog: StateCatalog) -> StateDef:
    """Estado derivado del avance cuando no hay columna `Estado` (o la celda esta vacia)."""
    if progress is None:
        return catalog.get('sin-iniciar')
    value = SecurityValidator.validate_percentage(progress)
    if value >= 100:
        return catalog.get('finalizada')
    return catalog.get('en-progreso') if value > 0 else catalog.get('sin-iniciar')


def resolve_state(raw: Any, catalog: StateCatalog, progress: Optional[float] = None) -> Optional[StateDef]:
    """Resuelve el estado de un hito. Devuelve None cuando el hito se excluye (marca de omitido).

    Orden: nombre/sinonimo normalizado; marca del tracker; desconocido -> "Sin clasificar" con
    advertencia. Bloqueado y En Pausa solo salen del texto de la columna `Estado`, nunca de marcas
    ni del avance. Un valor vacio se deriva del avance.
    """
    text = SecurityValidator.sanitize_html(raw)
    if not text:
        return derive_state(progress, catalog)
    text = text.replace(EMOJI_VARIATION, '').replace(TEXT_VARIATION, '')
    state = catalog.find(text)
    if state is not None:
        return state
    marks = [ch for ch in text if ch in TRACKER_MARKS]
    if marks:
        remainder = ''.join(ch for ch in text if ch not in TRACKER_MARKS).strip()
        state = catalog.find(remainder) if remainder else None
        if state is not None:
            return state
        key = TRACKER_MARKS[marks[0]]
        if key is None:
            return None
        if marks[0] == REPAIR_MARK:
            catalog.warn("La marca de reparacion del tracker (U+1F527) se interpreta como En Progreso")
        return catalog.get(key)
    catalog.warn(f"Estado desconocido '{_short(text)}' en la columna Estado; se muestra como "
                 f"{catalog.fallback.name}")
    return catalog.fallback


def aggregate_state(states: Sequence[StateDef], catalog: StateCatalog) -> StateDef:
    """Estado de una tarjeta compuesta: Bloqueado > En Pausa > todos iguales > En Progreso."""
    if not states:
        raise ValueError("aggregate_state requiere al menos un estado")
    dominant = [s for s in states if s.key in DOMINANT_STATE_KEYS]
    if dominant:
        return catalog.get(min(dominant, key=lambda s: (s.priority, s.key)).key)
    for key in ('finalizada', 'sin-iniciar'):
        if all(s.key == key for s in states):
            return catalog.get(key)
    return catalog.get('en-progreso')


def aggregate_progress(items: Iterable[Tuple[float, Optional[float]]]) -> float:
    """Avance de una tarjeta compuesta: ponderado por HH si todos las tienen (>0), si no promedio."""
    pairs = [(SecurityValidator.validate_percentage(p), h) for p, h in items]
    if not pairs:
        return 0.0
    if all(isinstance(h, (int, float)) and not isinstance(h, bool) and h > 0 for _, h in pairs):
        return sum(p * h for p, h in pairs) / sum(h for _, h in pairs)
    return sum(p for p, _ in pairs) / len(pairs)


class Milestone:
    """Modelo de Hito/Milestone con validación de seguridad"""
    
    def __init__(self, data: Dict[str, Any], catalog: Optional[StateCatalog] = None):
        self.validator = SecurityValidator()
        self.catalog = catalog if catalog is not None else build_state_catalog({})
        
        # Sanitizar y validar datos
        self.name = self.validator.sanitize_html(data.get('Entregable', 'Sin nombre'))
        self.description = self.validator.sanitize_html(data.get('Descripción', ''))
        self.start_date = self.validator.validate_date(data.get('Fecha Inicio', ''))
        self.end_date = self.validator.validate_date(data.get('Fecha Fin', ''))
        self.progress = self.validator.validate_percentage(data.get('% Avance', 0))
        # HH (opcional): pondera el avance de las tarjetas compuestas; sin HH valida se promedia.
        self.hh = self._parse_hh(data.get('HH'))
        self.layout_id = ''        # identificador estable para el layout (lo asigna ProjectTimeline)
        # Estado: columna 'Estado' (nombre/sinonimo/marca del tracker) o, sin ella, el avance.
        # None = hito excluido (marca de omitido).
        self.state = resolve_state(data.get('Estado'), self.catalog, self.progress)
        self.excluded = self.state is None
        self.status = self.state.name if self.state else ''
        self.responsible = self.validator.sanitize_html(data.get('Responsable', 'No asignado'))
        self.priority = self.validator.sanitize_html(data.get('Prioridad', 'Media'))
        self.risks = self.validator.sanitize_html(data.get('Riesgos', ''))
        
        # Flag: este hito es el hito de cierre/meta del proyecto (bandera)
        # Se configura externamente via flag_milestone en config.
        self.is_flag_milestone = False
        
        # Posicion en la linea de tiempo (la calcula ProjectTimeline); lado y carril salen del LayoutModel
        self.position = 0          # % de la linea de tiempo segun la fecha de inicio

    @staticmethod
    def _parse_hh(value: Any) -> Optional[float]:
        """HH positivas como float; cualquier otro valor (vacio, texto, NaN, <= 0) es None."""
        if isinstance(value, bool) or value is None:
            return None
        try:
            number = float(value)
        except (TypeError, ValueError):
            return None
        return number if math.isfinite(number) and number > 0 else None
    
    def to_dict(self) -> Dict[str, Any]:
        """Convierte a diccionario para template"""
        # Verificar si end_date es NaT (Not a Time)
        has_end_date = self.end_date is not None
        if has_end_date and hasattr(self.end_date, '__str__'):
            # Verificar si es NaT de pandas
            end_date_str = str(self.end_date)
            if end_date_str.lower() in ['nat', 'nan']:
                has_end_date = False
        
        return {
            'name': self.name,
            'description': self.description or 'Sin descripción',
            'start_date': self.start_date.strftime('%d/%m/%Y') if self.start_date and not self._is_nat(self.start_date) else '',
            'end_date': self.end_date.strftime('%d/%m/%Y') if has_end_date and self.end_date and not self._is_nat(self.end_date) else '',
            'progress': self.progress,
            'status': self.status,
            'status_class': self.state.key if self.state else '',
            'responsible': self.responsible or 'No asignado',
            'priority': self.priority,
            'risks': self.risks,
            'risk_severity': self._get_risk_severity(),
            'position': self.position,
            'icon': self.state.icon if self.state else '',
            'color': self.state.color if self.state else '',
            'date_display': self._get_date_display(),
            'is_flag': self.is_flag_milestone,
        }
    
    def _is_nat(self, date_value) -> bool:
        """Verifica si un valor es NaT (Not a Time)"""
        if date_value is None:
            return True
        if hasattr(date_value, '__str__'):
            return str(date_value).lower() in ['nat', 'nan']
        return False
    
    def _get_risk_severity(self) -> str:
        """Clasifica la severidad del riesgo del hito.

        Combina el texto del riesgo y la prioridad. Devuelve 'none' cuando no
        hay riesgo significativo (para excluirlo del grid de puntos de atencion).
        """
        risk_text = (self.risks or '').strip().lower()
        priority = (self.priority or '').strip().lower()

        # Textos que indican ausencia de riesgo real
        no_risk_markers = {'', 'ninguno', 'ninguno identificado', 'n/a', 'na',
                           'sin riesgo', 'sin riesgos', '-', 'none', 'sin novedad'}
        has_risk_text = risk_text not in no_risk_markers

        # Sin texto de riesgo real: no es punto de atencion, aunque tenga
        # prioridad alta (la prioridad sola no describe un riesgo concreto).
        if not has_risk_text:
            return 'none'

        # Alta severidad: palabras clave criticas en el texto, o prioridad
        # critica/alta que eleva un riesgo ya documentado.
        high_markers = ['alto', 'alta', 'crítico', 'critico', 'bloqueante', 'grave', 'crítica', 'critica']
        if any(w in risk_text for w in high_markers) or priority in {'crítica', 'critica', 'alta'}:
            return 'high'

        # Media severidad
        medium_markers = ['medio', 'media', 'moderado', 'moderada']
        if any(w in risk_text for w in medium_markers) or priority == 'media':
            return 'medium'

        # Texto de riesgo presente pero sin palabras de severidad -> bajo
        return 'low'

    def _get_date_display(self) -> str:
        """Fecha de inicio planificada formateada para la tarjeta.
        
        La logica de dos lineas (inicio + fin) se resuelve en el template
        HTML usando start_date, end_date y status del dict.
        """
        has_start = self.start_date and not self._is_nat(self.start_date)
        if not has_start:
            return ''
        return self.start_date.strftime('%d/%m/%y')

class ProjectTimeline:
    """Modelo de Timeline del proyecto.

    La fecha de inicio de cada hito da su posicion en la linea de tiempo; lado, carril, tamano del
    track y altura del contenedor los calcula layout.build_layout (sin umbrales ni alternancia fijos).
    """

    # Ancho disponible por defecto del track (px): cabe sin scroll horizontal desde 1024 px de pantalla.
    DEFAULT_AVAILABLE_PX = 940
    # Separacion visual del hito bandera (Acta de Cierre) respecto al ultimo
    # entregable. Evita un tramo vacio largo cuando la fecha del acta queda
    # lejos del inicio del ultimo entregable.
    FLAG_GAP_PCT = 10.0
    FLAG_MAX_POS = 97.0

    def __init__(self, milestones: List[Milestone], config: Dict[str, Any],
                 catalog: Optional[StateCatalog] = None,
                 layout_config: Optional[layout_geometry.LayoutConfig] = None):
        self.milestones = milestones
        self.config = config
        if catalog is None:
            catalog = milestones[0].catalog if milestones else build_state_catalog(config)
        self.catalog = catalog
        self.layout_config = layout_config or layout_geometry.LayoutConfig(available_px=self.DEFAULT_AVAILABLE_PX)
        self.timeline_start = None
        self.timeline_end = None
        self.total_days = 0
        self.layout: Optional[layout_geometry.LayoutModel] = None
        self.cards: List[Dict[str, Any]] = []

        self._calculate_timeline()
        self._position_milestones()
    
    def _calculate_timeline(self):
        """Calcula rango de timeline basado en fechas de inicio planificadas.
        
        Todos los hitos se posicionan por start_date. Si algun hito tiene
        end_date (finalizado), se incluye en el rango para que el eje cubra
        hasta esa fecha.
        """
        valid_dates = [m.start_date for m in self.milestones if m.start_date]
        # Incluir end_dates para extender el rango del eje si hay finalizados
        valid_dates += [m.end_date for m in self.milestones if m.end_date and not m._is_nat(m.end_date)]
        
        if valid_dates:
            self.timeline_start = min(valid_dates)
            self.timeline_end = max(valid_dates)
            
            # Extender timeline si se especifica en config
            if 'timeline_start' in self.config:
                config_start = SecurityValidator.validate_date(self.config['timeline_start'])
                if config_start and (not self.timeline_start or config_start < self.timeline_start):
                    self.timeline_start = config_start
            
            if 'timeline_end' in self.config:
                config_end = SecurityValidator.validate_date(self.config['timeline_end'])
                if config_end and (not self.timeline_end or config_end > self.timeline_end):
                    self.timeline_end = config_end
            
            if self.timeline_start and self.timeline_end:
                self.total_days = (self.timeline_end - self.timeline_start).days
                if self.total_days <= 0:
                    self.total_days = 100  # Valor por defecto seguro
    
    def _position_milestones(self):
        """Posiciona los hitos por fecha y delega lado, carril y tamano en layout.build_layout.

        - La posicion horizontal (%) sale de la fecha de inicio.
        - Los identificadores se asignan tras ordenar por (fecha, nombre): el resultado no depende
          del orden de las filas del Excel.
        - El hito bandera (Acta de Cierre) se ancla junto al ultimo entregable y nunca se agrupa.
        """
        if not self.timeline_start or not self.timeline_end or self.total_days <= 0:
            return

        positioned = sorted([m for m in self.milestones if m.start_date], key=lambda m: (m.start_date, m.name))
        for index, milestone in enumerate(positioned):
            milestone.layout_id = 'm%04d' % index
            days_from_start = (milestone.start_date - self.timeline_start).days
            milestone.position = max(0.0, min(100.0, (days_from_start / self.total_days) * 100))

        self._anchor_flag_milestones()

        self.layout = layout_geometry.build_layout(
            [layout_geometry.LayoutMilestone(id=m.layout_id, pos=m.position / 100.0, name=m.name,
                                             is_closing=m.is_flag_milestone) for m in positioned],
            self.layout_config)
        by_id = {m.layout_id: m for m in positioned}
        self.cards = [self._compose_card(placed, [by_id[i] for i in placed.members]) for placed in self.layout.cards]

    def _anchor_flag_milestones(self):
        """Ancla el Acta de Cierre junto al ultimo entregable en el eje.

        La posicion por fecha puede dejar un tramo largo sin hitos (p. ej. el
        ultimo entregable se coloca por su F.Ini y el acta semanas despues).
        Compacta ese hueco para que la bandera se lea como cierre del timeline.
        """
        flags = [m for m in self.milestones if m.is_flag_milestone and m.start_date]
        others = [m for m in self.milestones if (not m.is_flag_milestone) and m.start_date]
        if not flags or not others:
            return

        last = max(others, key=lambda m: m.position)
        target = min(self.FLAG_MAX_POS, last.position + self.FLAG_GAP_PCT)

        for flag in flags:
            if flag.position > target or flag.position <= last.position:
                flag.position = target

    # ------------------------------------------------------------------ tarjetas

    def _count_label(self, members: Sequence[Milestone]) -> str:
        """Conteo por estado de una tarjeta compuesta: "2 entregables · 1 bloqueado · 1 finalizada"."""
        counts: Dict[str, int] = {}
        for member in members:
            counts[member.state.key] = counts.get(member.state.key, 0) + 1
        ordered = sorted((s for s in self.catalog.states if s.key in counts), key=lambda s: (s.priority, s.key))
        parts = ['%d entregables' % len(members)] + ['%d %s' % (counts[s.key], s.name.lower()) for s in ordered]
        return ' \u00b7 '.join(parts)

    def _shorten(self, name: str) -> str:
        """Texto visible del nombre: recortado a `milestone_settings.max_name_length` si esta definido.

        El nombre completo siempre queda en `title` y en el modal.
        """
        settings = self.config.get('milestone_settings')
        limit = settings.get('max_name_length') if isinstance(settings, dict) else None
        if not limit or len(name) <= limit:
            return name
        return name[:limit - 1].rstrip() + '\u2026'

    def _compose_card(self, placed: layout_geometry.PlacedCard, members: List[Milestone]) -> Dict[str, Any]:
        """Datos de una tarjeta (simple o compuesta) para la plantilla, con la geometria del layout."""
        composite = len(members) > 1
        if composite:
            # Orden estable dentro de la tarjeta: fecha de inicio y luego nombre.
            def _orden(m):
                tiene = bool(m.start_date) and not m._is_nat(m.start_date)
                return (0 if tiene else 1, m.start_date.strftime('%Y-%m-%d') if tiene else '', m.name)
            members = sorted(members, key=_orden)
        first = members[0].to_dict()
        card: Dict[str, Any] = dict(first)
        card.update({
            'composite': composite,
            'member_names': [m.name for m in members],
            'position': round(placed.x_center_px / self.layout.track_px * 100, 4),
            'side': placed.side,
            'is_above': placed.side == 'above',
            'lane': placed.lane,
            'top_px': round(placed.body.y, 2),
            'offset_px': round(placed.connector.h, 2),
            'count_label': '',
            'members_json': '',
            'first_name': '',
            'all_names': '',
        })
        card['display_name'] = self._shorten(card['name'])
        card['display_first'] = ''
        if not composite:
            return card

        card['display_first'] = self._shorten(members[0].name)
        state = aggregate_state([m.state for m in members], self.catalog)
        risk_lines = []
        for member in members:
            data = member.to_dict()
            if data['risk_severity'] != 'none' and member.risks:
                risk_lines.append('%s: %s' % (member.name, member.risks))
            elif member.state.attention:
                risk_lines.append('%s: Estado: %s' % (member.name, member.state.name))
        responsibles = []
        for member in members:
            if member.responsible and member.responsible not in responsibles:
                responsibles.append(member.responsible)
        severities = [m.to_dict()['risk_severity'] for m in members]
        order = ('high', 'medium', 'low')
        card.update({
            'name': '%d entregables' % len(members),
            'display_name': '%d entregables' % len(members),
            'first_name': members[0].name,
            'all_names': '\n'.join(m.name for m in members),
            'description': 'Agrupa %d entregables con la misma fecha de inicio o muy cercana.' % len(members),
            'status': state.name,
            'status_class': state.key,
            'icon': state.icon,
            'color': state.color,
            'progress': round(aggregate_progress([(m.progress, m.hh) for m in members]), 1),
            'end_date': '',
            'responsible': ', '.join(responsibles) or 'No asignado',
            'risks': '; '.join(risk_lines),
            'risk_severity': next((s for s in order if s in severities), 'none'),
            'is_flag': False,
            'count_label': self._count_label(members),
            'members_json': json.dumps([{
                'name': m.name, 'status': m.status, 'icon': m.state.icon, 'color': m.state.color,
                'progress': round(m.progress, 1),
            } for m in members], ensure_ascii=False, separators=(',', ':')),
        })
        return card

    def get_layout_data(self) -> Dict[str, Any]:
        """Dimensionamiento del template, tomado del LayoutModel (no hay constantes de colocacion aqui)."""
        cfg = self.layout_config
        model = self.layout
        track_px = model.track_px if model else layout_geometry.compute_track_px([], cfg)
        height = model.container_height_px if model else 2 * layout_geometry.V_PAD_PX

        # El eje termina en el Acta de Cierre (ultimo entregable): sin tramo vacio tras la bandera.
        axis_end_pct = 100.0
        if self.cards and self.cards[-1]['is_flag']:
            axis_end_pct = max(self.cards[-1]['position'], 1.0)

        return {
            'milestone_count': len([m for m in self.milestones if m.start_date]),
            'card_count': len(self.cards),
            'track_px': track_px,
            'card_w_px': cfg.card_w_px,
            'card_h_px': cfg.card_h_px,
            # Separacion entre carriles = alto de tarjeta + hueco (variable CSS de respaldo del --offset).
            'lane_step_px': cfg.card_h_px + cfg.card_min_gap_px,
            'connector_base_px': layout_geometry.CONNECTOR_BASE_PX,
            'name_max_lines': cfg.name_max_lines,
            'lanes_above': model.lanes_above if model else 0,
            'lanes_below': model.lanes_below if model else 0,
            'container_height_px': height,
            'axis_y_px': model.axis_y_px if model else layout_geometry.V_PAD_PX,
            'axis_end_pct': axis_end_pct,
            'label_w_px': layout_geometry.LABEL_W_PX,
            'label_h_px': layout_geometry.LABEL_H_PX,
            'label_offset_px': layout_geometry.LABEL_OFFSET_PX,
            'label_gap_px': layout_geometry.LABEL_GAP_PX + layout_geometry.CONNECTOR_W_PX // 2,
            'warnings': list(model.warnings) if model else [],
        }
    
    def get_progress_data(self) -> Dict[str, Any]:
        """Calcula métricas de progreso"""
        total = len(self.milestones)
        counts: Dict[str, int] = {}
        for m in self.milestones:
            counts[m.state.key] = counts.get(m.state.key, 0) + 1
        completed = counts.get('finalizada', 0)
        in_progress = counts.get('en-progreso', 0)
        not_started = counts.get('sin-iniciar', 0)
        
        avg_progress = sum(m.progress for m in self.milestones) / total if total > 0 else 0
        
        return {
            'total': total,
            'completed': completed,
            'in_progress': in_progress,
            'not_started': not_started,
            'state_counts': [{'state': s, 'count': counts.get(s.key, 0)} for s in self.catalog.states],
            'completion_rate': (completed / total * 100) if total > 0 else 0,
            'avg_progress': avg_progress
        }
    
    def get_risks(self) -> List[Dict[str, str]]:
        """Extrae SOLO los puntos de atencion significativos.

        Un entregable entra al grid de riesgos si su severidad calculada no es
        'none' (tiene texto de riesgo real o prioridad alta/critica). Se ordenan
        por severidad (alto -> medio -> bajo) para dar jerarquia visual.
        """
        severity_labels = {'high': 'Alto', 'medium': 'Medio', 'low': 'Bajo'}
        severity_order = {'high': 0, 'medium': 1, 'low': 2}

        attention_risks = []
        other_risks = []
        for milestone in self.milestones:
            severity = milestone._get_risk_severity()
            attention = milestone.state.attention
            if severity == 'none' and not attention:
                continue
            risk_text = milestone.risks if severity != 'none' else ''
            if attention:
                # Los estados con attention entran siempre, con la severidad propia del estado
                # si es mayor que la del texto de riesgo.
                state_severity = ATTENTION_SEVERITY.get(milestone.state.key, 'low')
                if severity == 'none' or severity_order[state_severity] < severity_order[severity]:
                    severity = state_severity
                if not risk_text:
                    risk_text = 'Estado: ' + milestone.state.name
            entry = {
                'milestone': milestone.name,
                'risk': risk_text,
                'status': milestone.status,
                'icon': milestone.state.icon,
                'responsible': milestone.responsible or 'No asignado',
                'severity': severity,
                'severity_label': severity_labels.get(severity, 'Bajo')
            }
            (attention_risks if attention else other_risks).append(entry)

        attention_risks.sort(key=lambda r: severity_order.get(r['severity'], 99))
        other_risks.sort(key=lambda r: severity_order.get(r['severity'], 99))
        # Los estados de atencion nunca se truncan; el limite defensivo aplica al resto.
        return attention_risks + other_risks[:12]

# ============================================================================
# CONFIGURACION: CLAVES, VALIDACION Y FUSION
# ============================================================================

COLOR_KEYS = ('timeline_base', 'progress_bar', 'completed', 'in_progress', 'not_started', 'closing_zone',
              'risk_high', 'risk_medium', 'risk_low')
USER_LAYOUT_KEYS = ('card_min_gap_px', 'max_lanes_per_side', 'name_max_lines', 'group_close_milestones',
                    'max_track_px')
NAME_LENGTH_RANGE = (8, 200)
# Unico registro de las claves que el generador lee: nombre -> subclaves (None = sin subclaves fijas).
# SKILL.md y config.example.json solo pueden nombrar claves de este registro (lo verifica la suite).
CONFIG_KEYS: Dict[str, Optional[frozenset]] = {
    'project_title': None, 'project_code': None, 'company_name': None, 'flag_milestone': None,
    'show_legend': None, 'show_risk_section': None, 'timeline_start': None, 'timeline_end': None,
    'colors': frozenset(COLOR_KEYS),
    'layout': frozenset(USER_LAYOUT_KEYS),
    'milestone_settings': frozenset({'max_name_length'}),
    'states': None,
}
STRING_KEYS = ('project_title', 'project_code', 'company_name', 'flag_milestone')
BOOLEAN_KEYS = ('show_legend', 'show_risk_section')
DATE_KEYS = ('timeline_start', 'timeline_end')
# Claves que existieron y ya no se leen: se avisa de forma explicita.
OBSOLETE_KEYS = ('milestone_alternation',)

_DEFAULT_LAYOUT = layout_geometry.LayoutConfig()
DEFAULT_CONFIG: Dict[str, Any] = {
    'project_title': 'RoadMap del Proyecto',
    'project_code': '',
    'company_name': 'Beconsult INTELIX',
    'colors': {
        'timeline_base': '#00bdcf',
        'progress_bar': '#2b6cb0',
        'completed': '#28a745',
        'in_progress': '#17a2b8',
        'not_started': '#64748b',
        'risk_high': '#dc3545',
        'risk_medium': '#f59e0b',
        'risk_low': '#28a745',
    },
    'show_legend': True,
    'show_risk_section': True,
    'layout': {name: getattr(_DEFAULT_LAYOUT, name) for name in USER_LAYOUT_KEYS},
}


def deep_merge(base: Dict[str, Any], override: Dict[str, Any]) -> Dict[str, Any]:
    """Fusion profunda: los diccionarios se combinan clave a clave y el valor del usuario gana.

    No modifica las entradas. Es idempotente: deep_merge(deep_merge(b, o), o) == deep_merge(b, o).
    """
    merged = copy.deepcopy(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = deep_merge(merged[key], value)
        else:
            merged[key] = copy.deepcopy(value)
    return merged


def validate_config(raw: Any) -> Tuple[Dict[str, Any], List[str]]:
    """Valida la configuracion del usuario. Devuelve (solo lo valido, advertencias).

    - Numericos fuera de rango: se acotan con advertencia. Tipo incorrecto: se descarta con advertencia
      (la fusion deja el valor por defecto).
    - Claves desconocidas (incluida `timeline_settings`) y obsoletas: advertencia y no se honran.
    - Las claves que empiezan por `_` son notas y se ignoran sin aviso.
    - Las advertencias nombran la clave, nunca contenido del Excel.
    """
    notes: List[str] = []
    if not isinstance(raw, dict):
        return {}, ["La configuracion debe ser un objeto JSON; se usan los valores por defecto"]

    def section(name: str, value: Any) -> Optional[Dict[str, Any]]:
        if isinstance(value, dict):
            return value
        notes.append(f"La clave '{name}' debe ser un objeto; se usan los valores por defecto")
        return None

    def unknown_children(name: str, value: Dict[str, Any]) -> Dict[str, Any]:
        known = CONFIG_KEYS[name] or frozenset()
        kept = {}
        for child, child_value in value.items():
            if str(child).startswith('_'):
                continue
            if child in known:
                kept[child] = child_value
            else:
                notes.append(f"Clave de configuracion desconocida '{name}.{_short(child)}'; se ignora")
        return kept

    clean: Dict[str, Any] = {}
    for key, value in raw.items():
        if str(key).startswith('_'):
            continue
        if key in OBSOLETE_KEYS:
            notes.append(f"La clave '{key}' esta obsoleta: ya no se lee y se ignora")
        elif key not in CONFIG_KEYS:
            notes.append(f"Clave de configuracion desconocida '{_short(key)}'; se ignora")
        elif key in STRING_KEYS:
            if isinstance(value, str):
                clean[key] = value
            else:
                notes.append(f"La clave '{key}' debe ser texto; se usa el valor por defecto")
        elif key in BOOLEAN_KEYS:
            if isinstance(value, bool):
                clean[key] = value
            else:
                notes.append(f"La clave '{key}' debe ser true o false; se usa el valor por defecto")
        elif key in DATE_KEYS:
            if isinstance(value, str) and SecurityValidator.validate_date(value):
                clean[key] = value
            else:
                notes.append(f"La clave '{key}' debe ser una fecha (AAAA-MM-DD); se ignora")
        elif key == 'states':
            if isinstance(value, dict):
                clean[key] = value  # el catalogo valida cada estado y campo
            else:
                notes.append("La clave 'states' debe ser un objeto; se usa el catalogo por defecto")
        elif key == 'colors':
            children = section(key, value)
            if children is not None:
                colors = {}
                for name, color in unknown_children(key, children).items():
                    if isinstance(color, str) and COLOR_PATTERN.fullmatch(color):
                        colors[name] = color.lower()
                    else:
                        notes.append(f"colors.{name}: color no valido, se usa el valor por defecto (formato #RRGGBB)")
                clean[key] = colors
        elif key == 'layout':
            children = section(key, value)
            if children is not None:
                values, layout_notes = layout_geometry.LayoutConfig.validate(**unknown_children(key, children))
                clean[key] = values
                notes.extend(layout_notes)
        elif key == 'milestone_settings':
            children = section(key, value)
            if children is not None:
                settings = {}
                length = unknown_children(key, children).get('max_name_length')
                if length is not None or 'max_name_length' in children:
                    low, high = NAME_LENGTH_RANGE
                    if isinstance(length, bool) or not isinstance(length, int):
                        notes.append("milestone_settings.max_name_length: tipo incorrecto, "
                                     "se usa el valor por defecto")
                    else:
                        limited = max(low, min(high, length))
                        if limited != length:
                            notes.append(f"milestone_settings.max_name_length: {length} fuera de rango "
                                         f"[{low}, {high}], se usa {limited}")
                        settings['max_name_length'] = limited
                clean[key] = settings
    return clean, notes


# ============================================================================
# PROCESADOR PRINCIPAL
# ============================================================================

class RoadmapGenerator:
    """Generador principal de Roadmap HTML"""
    
    def __init__(self, config_path: Optional[str] = None, now: Optional[datetime.datetime] = None):
        """`now` inyecta la fecha de generacion (sello del HTML y nombre del archivo); sin ella, la actual."""
        self.validator = SecurityValidator()
        self.now = now
        self.config = self._load_config(config_path)
        self.catalog = build_state_catalog(self.config)
        for note in self._config_notes:
            self.catalog.warn(note)
        self.env = self._setup_jinja()
        self.debug = False
        self.last_layout: Optional[layout_geometry.LayoutModel] = None
        self.last_cards: List[Dict[str, Any]] = []

    def _current_time(self) -> datetime.datetime:
        return self.now if self.now is not None else datetime.datetime.now()

    def _build_layout_config(self) -> layout_geometry.LayoutConfig:
        """LayoutConfig desde `config['layout']`, ya validada y fusionada con los valores por defecto."""
        return layout_geometry.LayoutConfig(available_px=ProjectTimeline.DEFAULT_AVAILABLE_PX,
                                            **self.config['layout'])

    def _load_config(self, config_path: Optional[str]) -> Dict[str, Any]:
        """Carga la configuracion: JSON -> validacion -> fusion profunda con los valores por defecto.

        Las advertencias quedan en `self._config_notes` y se publican en el catalogo (consola e informe).
        """
        self._config_notes: List[str] = []
        user_config: Dict[str, Any] = {}
        if config_path and self.validator.validate_file_path(config_path):
            try:
                with open(config_path, 'r', encoding='utf-8') as f:
                    raw = json.load(f)
            except (ValueError, OSError) as e:
                # json.JSONDecodeError es ValueError; no se muestra el contenido del archivo.
                self._config_notes.append(
                    f"No se pudo leer la configuracion ({type(e).__name__}); se usan los valores por defecto")
            else:
                user_config, notes = validate_config(raw)
                self._config_notes.extend(notes)
        return deep_merge(DEFAULT_CONFIG, user_config)
    
    def build_output_filename(self) -> str:
        """Construye el nombre de archivo del roadmap a partir del proyecto.

        Formato: Roadmap_<CODIGO>_<descripcion>_<YYYY-MM-DD>.html
        - CODIGO: config 'project_code' (si existe).
        - descripcion: config 'project_title' saneado a slug.
        - fecha: fecha de generacion (hoy).
        Todos los fragmentos se sanean para ser seguros como nombre de archivo.
        """
        code = self.validator.safe_filename_slug(self.config.get('project_code', ''), 30)
        title = self.validator.safe_filename_slug(self.config.get('project_title', 'Roadmap'), 60)
        date_str = self._current_time().strftime('%Y-%m-%d')

        parts = ['Roadmap']
        if code:
            parts.append(code)
        if title:
            parts.append(title)
        parts.append(date_str)

        return '_'.join(parts) + '.html'

    def _resolve_output_path(self, output_path: str) -> str:
        """Decide la ruta final del HTML.

        - Si output_path apunta a un directorio (existe como dir, termina en
          separador, o no tiene extension .html) -> se genera el nombre
          dinamico (Roadmap_<codigo>_<desc>_<fecha>.html) dentro de esa carpeta.
        - Si output_path es un archivo .html explicito -> se respeta tal cual.
        """
        looks_like_dir = (
            output_path.endswith(('/', '\\'))
            or os.path.isdir(output_path)
            or os.path.splitext(output_path)[1].lower() != '.html'
        )

        if looks_like_dir:
            directory = output_path.rstrip('/\\')
            filename = self.build_output_filename()
            return os.path.join(directory, filename) if directory else filename

        return output_path

    def _setup_jinja(self) -> Environment:
        """Configura entorno Jinja2 con seguridad"""
        template_path = os.path.join(os.path.dirname(__file__), 'assets')
        
        # Crear directorio si no existe
        os.makedirs(template_path, exist_ok=True)
        
        # Verificar que los assets existan
        required_assets = ['roadmap-template.html', 'logointelix-sin-fondo.png']
        for asset in required_assets:
            asset_path = os.path.join(template_path, asset)
            if not os.path.exists(asset_path):
                print(f"Advertencia: Asset no encontrado: {asset}")
        
        return Environment(
            loader=FileSystemLoader(template_path),
            autoescape=select_autoescape(['html', 'xml']),
            trim_blocks=True,
            lstrip_blocks=True
        )

    def _load_logo(self, filename: str, fallback_label: str, fallback_color: str) -> Markup:
        """Carga un logo SVG del directorio de assets para embeberlo inline.

        Los SVG son assets propios y confiables (no entrada de usuario), por eso
        se marcan como Markup seguro. Si el archivo no existe, genera un SVG de
        respaldo con el nombre, garantizando que el HTML sea 100% autonomo.
        """
        assets_dir = os.path.join(os.path.dirname(__file__), 'assets')
        logo_path = os.path.join(assets_dir, filename)

        if os.path.exists(logo_path):
            try:
                with open(logo_path, 'r', encoding='utf-8') as f:
                    svg = f.read()
                # Remover declaracion XML si existe (no valida inline en HTML)
                if svg.lstrip().startswith('<?xml'):
                    svg = svg.split('?>', 1)[1].strip()
                return Markup(svg)
            except (IOError, OSError) as e:
                print(f"Advertencia: no se pudo leer {filename}: {e}")

        # Fallback SVG autocontenido
        safe_label = html.escape(fallback_label)
        fallback = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 46" '
            f'width="140" height="46" role="img" aria-label="{safe_label}">'
            f'<rect width="140" height="46" rx="8" fill="{fallback_color}"/>'
            f'<text x="70" y="29" font-family="Arial, sans-serif" font-size="16" '
            f'font-weight="bold" fill="#ffffff" text-anchor="middle">{safe_label}</text>'
            f'</svg>'
        )
        return Markup(fallback)

    def _load_logo_image(self, filename: str, alt: str,
                         svg_fallback: str, fallback_color: str) -> Markup:
        """Carga un logo raster (PNG/JPG) y lo embebe como data URI base64.

        Es el mismo enfoque de las skills de matriz de requerimientos, pero
        embebido en el HTML para que el archivo sea 100% portable (sin rutas
        externas). Si el raster no existe, cae al logo SVG indicado.
        """
        assets_dir = os.path.join(os.path.dirname(__file__), 'assets')
        logo_path = os.path.join(assets_dir, filename)

        ext = os.path.splitext(filename)[1].lower()
        mime = {'.png': 'image/png', '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg', '.gif': 'image/gif'}.get(ext, 'image/png')

        if os.path.exists(logo_path):
            try:
                with open(logo_path, 'rb') as f:
                    encoded = base64.b64encode(f.read()).decode('ascii')
                safe_alt = html.escape(alt)
                return Markup(
                    f'<img src="data:{mime};base64,{encoded}" '
                    f'alt="{safe_alt}" class="logo-img">'
                )
            except (IOError, OSError) as e:
                print(f"Advertencia: no se pudo leer {filename}: {e}")

        # Fallback: logo SVG (tambien embebido y autonomo)
        return self._load_logo(svg_fallback, alt, fallback_color)

    def read_excel(self, excel_path: str) -> List[Milestone]:
        """Lee archivo Excel con validación de seguridad"""
        if not self.validator.validate_file_path(excel_path):
            raise ValueError(f"Ruta de archivo no válida: {excel_path}")
        
        try:
            # Leer Excel
            df = pd.read_excel(excel_path)
            
            # Validar columnas mínimas requeridas.
            # Fecha Fin es opcional (solo aplica a entregables finalizados).
            # 'Estado' es opcional: sin esa columna el estado se deriva del avance.
            required_cols = {'Entregable', 'Fecha Inicio', '% Avance'}
            missing_cols = required_cols - set(df.columns)
            
            if missing_cols:
                raise ValueError(f"Columnas requeridas faltantes: {missing_cols}")
            
            # Descartar filas totalmente vacias (limpieza de datos basura)
            df = df.dropna(how='all')

            # Entregable marcado como hito de cierre/meta (bandera)
            flag_name = (self.config.get('flag_milestone') or '').strip().lower()

            # Convertir a milestones, filtrando filas invalidas
            milestones = []
            skipped = 0
            excluded = 0
            for _, row in df.iterrows():
                milestone_data = {col: row[col] for col in df.columns}
                candidate = Milestone(milestone_data, self.catalog)

                # Marca de omitido del tracker: el hito se excluye del roadmap
                if candidate.excluded:
                    excluded += 1
                    continue

                # Marcar hito de cierre/meta
                if flag_name and (candidate.name or '').strip().lower() == flag_name:
                    candidate.is_flag_milestone = True

                # Un hito valido requiere nombre no vacio Y fecha de inicio
                # planificada valida. Fecha Fin es opcional (solo aplica a
                # entregables finalizados).
                has_name = bool(candidate.name and candidate.name.strip())
                has_start_date = (
                    candidate.start_date is not None
                    and not candidate._is_nat(candidate.start_date)
                )

                if not has_name or not has_start_date:
                    skipped += 1
                    continue

                milestones.append(candidate)

            if skipped and self.debug:
                print(f"   {skipped} fila(s) descartada(s) por datos incompletos")

            if excluded and self.debug:
                print(f"   {excluded} fila(s) excluida(s) por marca de omitido")

            if not milestones:
                raise ValueError(
                    "No se encontraron hitos validos. Verifica que cada fila tenga "
                    "'Entregable' y 'Fecha Inicio'."
                )

            return milestones
            
        except Exception as e:
            raise ValueError(f"Error procesando Excel: {e}")
    
    def generate(self, excel_path: str, output_path: str) -> str:
        """Genera roadmap HTML"""
        print(f"Generando roadmap desde: {excel_path}")
        
        # 1. Leer y validar datos
        milestones = self.read_excel(excel_path)
        print(f"   {len(milestones)} hitos procesados")
        
        # 2. Crear timeline
        timeline = ProjectTimeline(milestones, self.config, self.catalog, self._build_layout_config())
        progress = timeline.get_progress_data()
        self.last_layout = timeline.layout
        self.last_cards = timeline.cards
        # Una advertencia por problema del layout (p. ej. max_track_px agotado): consola e informe HTML.
        for note in (timeline.layout.warnings if timeline.layout else []):
            self.catalog.warn(note)

        # Metricas generadas desde el catalogo: los tres estados originales siempre; los demas
        # (Bloqueado, En Pausa, Sin clasificar, personalizados) cuando tienen hitos.
        metrics = [{'label': 'Total Hitos', 'value': progress['total'], 'variant': 'is-total', 'color': ''}]
        for item in progress['state_counts']:
            state = item['state']
            if item['count'] > 0 or state.key in LEGEND_CLASSES:
                metrics.append({'label': state.name, 'value': item['count'],
                                'variant': 'is-' + state.key, 'color': state.color})
        state_views = [{'key': s.key, 'name': s.name, 'icon': s.icon, 'color': s.color,
                        'legend_class': s.legend_class} for s in self.catalog.states]

        # 3. Preparar datos para template
        template_data = {
            'project_title': self.validator.sanitize_html(self.config.get('project_title', '')),
            'company_name': self.validator.sanitize_html(self.config.get('company_name', '')),
            'generation_date': self._current_time().strftime('%d/%m/%Y %H:%M'),
            # Logo INTELIX corporativo (mismo PNG que usan las skills de matriz),
            # embebido como data URI base64 para HTML 100% portable.
            'logo_intelix': self._load_logo_image(
                'logointelix-sin-fondo.png', 'INTELIX',
                svg_fallback='logo-intelix.svg', fallback_color='#0369a1'
            ),
            'cards': timeline.cards,
            'progress_data': progress,
            'metrics': metrics,
            'layout': timeline.get_layout_data(),
            'risks': timeline.get_risks(),
            'colors': self.config.get('colors', {}),
            # Catalogo de estados: leyenda, contadores, etiquetas y modal salen de aqui
            'states': state_views,
            'state_colors': {s['key']: s['color'] for s in state_views},
            'state_map': {s['name']: {'key': s['key'], 'cls': s['key'], 'icon': s['icon'], 'color': s['color']}
                          for s in state_views},
            'warnings': list(self.catalog.warnings),
            'config': {
                'show_legend': self.config.get('show_legend', True),
                'show_risk_section': self.config.get('show_risk_section', True)
            }
        }
        
        # 4. Renderizar template
        template = self.env.get_template('roadmap-template.html')
        html_content = template.render(**template_data)

        # 5. Resolver ruta final.
        # Si output_path es un directorio (existente, o termina en separador,
        # o no tiene extension .html), se usa como carpeta destino y el nombre
        # del archivo se construye dinamicamente desde el proyecto + fecha.
        final_path = self._resolve_output_path(output_path)

        # 6. Guardar archivo
        output_dir = os.path.dirname(final_path)
        if output_dir:
            os.makedirs(output_dir, exist_ok=True)

        with open(final_path, 'w', encoding='utf-8') as f:
            f.write(html_content)

        output_path = final_path
        print(f"Roadmap generado: {output_path}")
        print(f"   Progreso total: {template_data['progress_data']['completion_rate']:.1f}%")
        print(f"   Puntos de atención: {len(template_data['risks'])}")
        
        return output_path

# ============================================================================
# MAIN Y CLI
# ============================================================================

def _configure_console():
    """Evita errores de codificacion en consolas que no admiten ciertos caracteres."""
    for flujo in (sys.stdout, sys.stderr):
        reconfigurar = getattr(flujo, "reconfigure", None)
        if callable(reconfigurar):
            try:
                reconfigurar(errors="replace")
            except (ValueError, OSError):
                pass


def main():
    _configure_console()
    parser = argparse.ArgumentParser(
        description='Generador de Roadmap de Proyecto en HTML - Skill INTELIX',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Ejemplos:
  %(prog)s --input plan.xlsx --output roadmap.html
  %(prog)s --config config.json --input plan.xlsx
  %(prog)s --debug --input plan.xlsx
        
Cumple con:
  - Directiva de Seguridad Baseline (seguridad-baseline.md)
  - Estándares Intelix (estandares-desarrollo-intelix.md)
  - Validación XSS y path traversal prevention
        """
    )
    
    parser.add_argument('--input', '-i', required=True,
                       help='Archivo Excel de entrada (PLAN-ESTIMACION-*.xlsx)')
    parser.add_argument('--output', '-o', default='output/roadmap.html',
                       help='Archivo HTML de salida (default: output/roadmap.html)')
    parser.add_argument('--config', '-c',
                       help='Archivo de configuración JSON (opcional)')
    parser.add_argument('--debug', action='store_true',
                       help='Modo debug con información detallada')
    
    args = parser.parse_args()
    
    try:
        # Validar seguridad de rutas
        validator = SecurityValidator()
        if not validator.validate_file_path(args.input):
            print("Error: Ruta de archivo de entrada no válida")
            sys.exit(1)
        
        if args.config and not validator.validate_file_path(args.config):
            print("Error: Ruta de archivo de configuración no válida")
            sys.exit(1)
        
        if not validator.validate_file_path(args.output):
            print("Error: Ruta de archivo de salida no válida")
            sys.exit(1)
        
        # Generar roadmap
        generator = RoadmapGenerator(args.config)
        generator.debug = args.debug
        output_path = generator.generate(args.input, args.output)
        
        if args.debug:
            print("\nDEBUG INFO:")
            print(f"   Configuración cargada: {len(generator.config.keys())} parámetros")
            print(f"   Ruta absoluta output: {os.path.abspath(output_path)}")
            print(f"   Tamaño del archivo: {os.path.getsize(output_path) / 1024:.1f} KB")
        
        print(f"\n¡Roadmap generado exitosamente!")
        print(f"   Archivo: {os.path.abspath(output_path)}")
        print(f"   Abrir en navegador: {Path(output_path).resolve().as_uri()}")
        
    except ValueError as e:
        print(f"Error de validación: {e}")
        sys.exit(1)
    except Exception as e:
        print(f"Error inesperado: {e}")
        if args.debug:
            import traceback
            traceback.print_exc()
        sys.exit(1)

if __name__ == '__main__':
    main()