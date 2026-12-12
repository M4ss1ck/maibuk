import { options } from "preact";
import { timeLeft, watchReadingActivity } from "./reading-time";
import {
  mountApp,
  unmountApp,
  DEFAULT_APPEARANCE,
  type ChromeLabels,
  type ChromeState,
  type FrameBridge,
  type SidePanelFocusRequest,
  type SidePanelTab,
} from "./app";
import { createArchive, DocumentError, FB2_MAX_BYTES, rangedFile } from "./archive";
import { createComic } from "./comic";
import { createCovers } from "./covers";
import { type ChapterStart, createContents, documentOutline } from "./contents";
import { createFind } from "./find";
import { createFlow, textNodes, type FlowAnchor } from "./flow";
import { hooks, positionDebounceMs } from "./hooks";
import { createMeta } from "./meta";
import { createPdf, importPdfjs, MAX_CACHED_PAGES } from "./pdf";
import { createPosition, flowFraction } from "./position";
import { type ReadingTheme, shownReadingTheme, toReadingTheme } from "./reading-theme";
import { type TapZoneLayout, tapZoneAction, toTapZoneLayout } from "./tap-zones";
import { WIDE_MIN_WIDTH } from "./use-layout-mode";
import { clearFilters, defaultShelfView } from "./shelf-options";
import { fill } from "./shelf-query";
import { samePlace } from "./bookmarks";
import { highlightAt, offsetsOf, paintHighlights, rangeAt } from "./highlights";
import { groupHighlights, highlightsHtml, highlightsMarkdown } from "./highlights-export";
import type { HighlightEditorState, SelectionMenuState } from "./highlight-ui";
import { cleanDefinition, type LookUpState, lookUpLanguage } from "./look-up";
import { createCodeViewFollower } from "./code-view-follow";
import { createFrameProtocol, errorCode, type FrameOpenMessage } from "./protocol";
import type {
  Appearance,
  Bookmark,
  Highlight,
  HighlightColor,
  FrameEntry,
  FrameFoliate,
  FrameLabels,
  FrameZoom,
  PagePosition,
  ReaderSettings,
  ReadingPosition,
  FrameFont,
  TextSettings,
} from "./types";
import { fontFamilyFor, registerUserFont, userFontId } from "./fonts";
import { type TextScope, textSettingsOf } from "./text-settings";

const STRINGS: Record<string, Record<string, string>> = {
  en: {
    back: "Back to Shelf",
    contents: "Contents",
    contentsEmpty: "This Document has no table of contents.",
    find: "Find in Document",
    searchPlaceholder: "Search in this Document",
    searchNext: "Next match",
    searchPrevious: "Previous match",
    searchClose: "Close search",
    searchNoMatches: "No matches",
    searchMatches: "{{current}} of {{total}}",
    pageOf: "{{page}} of {{count}}",
    pageLabeled: "{{label}} ({{page}} of {{count}})",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fitWidth: "Fit width",
    fitPage: "Fit page",
    zoomLevel: "{{percent}}%",
    loading: "Opening your Document…",
    empty: "No Document open",
    previousPage: "Previous page",
    nextPage: "Next page",
    passwordTitle: "This PDF is password-protected",
    passwordLabel: "Password",
    passwordSubmit: "Open",
    passwordWrong: "That password didn't work. Try again.",
    errorCorrupt: "This PDF is damaged, so Reader can't open it.",
    errorEncrypted: "This PDF is encrypted, so Reader can't open it.",
    errorUnsupported: "Reader can't open this file format yet.",
    errorGeneric: "Reader can't open this file.",
    errorDrm: "This Document is protected by DRM, so Reader can't open it.",
    errorDamaged: "This file is damaged, so Reader can't open it.",
    errorTooLarge: "This file is too large for Reader to open.",
    errorTimeout: "This file took too long to open. Try again.",
    sectionPage: "{{page}} of {{count}} in this section",
    increaseFontSize: "Increase font size",
    decreaseFontSize: "Decrease font size",
    continuousScroll: "Continuous scroll",
    fullScreen: "Full screen",
    exitFullScreen: "Exit full screen",
    readingToolbar: "Reading toolbar",
    readingControls: "Reading controls",
    readingStatus: "Reading status",
    moreOptions: "More reading options",
    scrubber: "Position in Document",
    previousChapter: "Previous chapter",
    nextChapter: "Next chapter",
    statusBar: "Status bar",
    statusPage: "p. {{page}} of {{count}}",
    statusPercent: "{{percent}}%",
    statusChapterLeft: "{{minutes}} min left in chapter",
    statusBookLeft: "{{minutes}} min left in book",
    scrubberPage: "Page {{page}} of {{count}}",
    withChapter: "{{position}}, {{chapter}}",
    titleDetail: "{{author}} · {{chapter}}",
    tapZoneLayout: "Tap Zone Layout",
    tapZoneHint: "The page behind shows what each zone does. The center always opens the menu.",
    tapZonePreview: "Tap Zone preview",
    tapZoneSides: "Sides (default)",
    tapZoneUpDown: "Up/down",
    tapZoneRight: "Right hand",
    tapZoneLeft: "Left hand",
    tapZoneOff: "Off",
    tapZoneBack: "Back",
    tapZoneForward: "Forward",
    tapZoneMenu: "Menu",
    tapZoneSwipes: "Swipes turn pages in every layout except Off.",
    tapZoneOffNote: "Off: taps and swipes do not turn pages. Use the keys or the bottom bar.",
    tapZoneVolumeKeys: "On Android, the volume keys turn pages while Reader is on screen.",
    done: "Done",
    readingTheme: "Reading Theme",
    readingThemeLight: "Light",
    readingThemeSepia: "Sepia",
    readingThemeDark: "Dark",
    readingThemeBlack: "Black",
    readingThemeName: "{{theme}} Reading Theme",
    readingThemeScope: "Same for every Document",
    textSettings: "Text settings",
    textScope: "Apply to",
    textScopeAll: "All Documents",
    textScopeDocument: "This Document",
    textScopeAllNote: "Every Document without its own settings follows these.",
    textScopeDocumentNote: "{{title}} uses its own settings.",
    textScopeReset: "Reset to All Documents",
    textFont: "Font",
    textPublisher: "Publisher",
    fontRow: "Font, {{font}}",
    fontBack: "Back to Text settings",
    fontBundled: "Bundled",
    fontSystem: "System",
    fontYours: "Your fonts",
    fontPublisher: "Publisher font",
    fontPublisherNote: "The font the book sets",
    fontPublisherNamed: "The font the book sets · {{font}} in {{title}}",
    fontLiterataNote: "Serif made for long reading",
    fontAtkinsonNote: "Sans with letters that never look alike",
    fontDyslexicNote: "Weighted letters for dyslexic readers",
    fontMonoNote: "Monospace",
    fontSystemSerif: "System serif",
    fontSystemSerifNote: "This device's serif font",
    fontSystemSans: "System sans",
    fontSystemSansNote: "This device's sans-serif font",
    fontFile: "{{file}} · {{size}} KB",
    fontRemove: "Remove {{font}}",
    fontImport: "Import font file…",
    fontImportNote: "TTF, OTF or WOFF2. Kept on this device, not in Backups.",
    fontImporting: "Importing font…",
    fontImportError: "This file is not a font Reader can read.",
    fontFallback:
      "If a Document is set to a font that is no longer on this device, it opens in the Publisher font.",
    textSize: "Size",
    textSizeSmaller: "Smaller text",
    textSizeLarger: "Larger text",
    textPixels: "{{value}} px",
    textLineHeight: "Line height",
    textMargins: "Margins",
    textAlignment: "Alignment",
    textAlignLeft: "Left",
    textAlignJustify: "Justify",
    textHyphenation: "Hyphenation",
    textParagraphSpacing: "Paragraph spacing",
    textSpacingNone: "None",
    textSpacingSpaced: "Spaced",
    publisherStyles: "Publisher Styles",
    publisherStylesNote: "Off reads the book in your settings alone",
    customStyle: "Custom Style",
    customStyleRow: "Custom Style, {{rules}}",
    customStyleNone: "None",
    customStyleRule: "{{count}} rule",
    customStyleRules: "{{count}} rules",
    customStyleClose: "Close Custom Style",
    customStyleSnippets: "Snippets",
    customStyleSnippetIndents: "No first-line indents",
    customStyleSnippetLeft: "Left-align text",
    customStyleSnippetDropCaps: "Remove drop caps",
    customStyleSnippetFonts: "Ignore publisher fonts",
    customStyleSnippetLineHeight: "Normal line height",
    customStyleFileAll: "Custom Style for All Documents",
    customStyleFileDocument: "Custom Style for {{title}}",
    customStyleLine: "CSS · {{count}} line",
    customStyleLines: "CSS · {{count}} lines",
    customStyleRemoved: "{{count}} url() removed",
    customStyleRemovedMany: "{{count}} url() removed",
    customStyleOnLine: "on line {{lines}}.",
    customStyleOnLines: "on lines {{lines}}.",
    customStyleNetwork: "Custom Style cannot load anything from the network.",
    customStyleOrder: "Applied after Publisher Styles and your text settings, so these rules win.",
    customStyleRevert: "Revert",
    codeView: "Code view",
    codeViewClose: "Close Code view",
    codeViewReadOnly: "Read-only",
    codeViewVersion: "Version",
    codeViewFile: "As in file",
    codeViewShown: "As displayed",
    codeViewCopy: "Copy",
    codeViewSource: "Source",
    codeViewMarkup: "Markup",
    codeViewStyles: "Styles",
    codeViewFileCaption: "Exactly as the file has it. Nothing here can be changed.",
    codeViewShownCaption:
      "What Reader draws after cleaning the section: scripts removed, styles scoped to the page.",
    codeViewFileLabel: "{{source}}, as in file",
    codeViewShownLabel: "{{source}}, as displayed",
    codeViewUnavailable: "This section's source could not be read.",
    bookmarkAdd: "Add Bookmark",
    bookmarkRemove: "Remove Bookmark",
    bookmarkTitle: "Bookmark (B)",
    sidePanel: "Side panel",
    sidePanelToggle: "Contents, Bookmarks and Highlights",
    bookmarks: "Bookmarks",
    bookmarksCountOne: "{{count}} Bookmark · newest first",
    bookmarksCountOther: "{{count}} Bookmarks · newest first",
    bookmarksEmpty: "No Bookmarks yet. Press B to add one.",
    bookmarksError: "Bookmarks could not be loaded.",
    bookmarksHint: "Press B to add or remove a Bookmark on this page.",
    bookmarkRemoveNamed: "Remove Bookmark, {{where}}",
    bookmarkHere: "{{where}} · here",
    bookmarkToday: "Today",
    bookmarkYesterday: "Yesterday",
    highlights: "Highlights",
    highlightsFilter: "Filter by color",
    highlightsAll: "All",
    highlightsCountOne: "{{count}} Highlight · {{notes}} with notes",
    highlightsCountOther: "{{count}} Highlights · {{notes}} with notes",
    highlightsEmpty: "No Highlights yet. Select text, then choose a color in the menu.",
    highlightsError: "Highlights could not be loaded.",
    highlightsNoMatch: "No Highlights in {{color}}.",
    highlightsSendToNote: "Send to Note",
    highlightsExport: "Export Markdown",
    bookmarkPage: "p. {{page}}",
    bookmarkPercent: "{{percent}}%",
    selectionMenu: "Selection",
    highlightGroup: "Highlight",
    highlightWith: "Highlight {{color}}",
    colorYellow: "Yellow",
    colorGreen: "Green",
    colorBlue: "Blue",
    colorPink: "Pink",
    colorPurple: "Purple",
    selectionNote: "Note",
    selectionCopy: "Copy",
    selectionLookUp: "Look up",
    lookUpTitle: "Word lookup",
    lookUpClose: "Close Word lookup",
    lookUpFromDocument: "{{language}} · from the Document's language",
    lookUpFromApp: "{{language}} · from the app language",
    lookUpLoading: "Loading…",
    lookUpNotFound: "No definition found",
    lookUpAttribution: "Definitions from Wiktionary, CC BY-SA.",
    lookUpWiktionary: "View on Wiktionary",
    lookUpCopy: "Copy word",
    selectionFind: "Find in Document",
    highlightTitle: "Highlight",
    highlightColor: "Color",
    highlightNote: "Note",
    highlightDelete: "Delete highlight",
    highlightCancel: "Cancel",
    highlightSave: "Save",
  },
  es: {
    back: "Volver al estante",
    contents: "Contenido",
    contentsEmpty: "Este documento no tiene índice.",
    find: "Buscar en el documento",
    searchPlaceholder: "Buscar en este documento",
    searchNext: "Coincidencia siguiente",
    searchPrevious: "Coincidencia anterior",
    searchClose: "Cerrar búsqueda",
    searchNoMatches: "Sin coincidencias",
    searchMatches: "{{current}} de {{total}}",
    pageOf: "{{page}} de {{count}}",
    pageLabeled: "{{label}} ({{page}} de {{count}})",
    zoomIn: "Acercar",
    zoomOut: "Alejar",
    fitWidth: "Ajustar al ancho",
    fitPage: "Ajustar a la página",
    zoomLevel: "{{percent}}%",
    loading: "Abriendo tu documento…",
    empty: "Ningún documento abierto",
    previousPage: "Página anterior",
    nextPage: "Página siguiente",
    passwordTitle: "Este PDF está protegido con contraseña",
    passwordLabel: "Contraseña",
    passwordSubmit: "Abrir",
    passwordWrong: "Esa contraseña no funcionó. Inténtalo de nuevo.",
    errorCorrupt: "Este PDF está dañado, así que Lector no puede abrirlo.",
    errorEncrypted: "Este PDF está cifrado, así que Lector no puede abrirlo.",
    errorUnsupported: "Lector todavía no puede abrir este formato.",
    errorGeneric: "Lector no puede abrir este archivo.",
    errorDrm: "Este documento está protegido con DRM, así que Lector no puede abrirlo.",
    errorDamaged: "Este archivo está dañado, así que Lector no puede abrirlo.",
    errorTooLarge: "Este archivo es demasiado grande para que Lector lo abra.",
    errorTimeout: "Este archivo tardó demasiado en abrirse. Inténtalo de nuevo.",
    sectionPage: "{{page}} de {{count}} en esta sección",
    increaseFontSize: "Aumentar tamaño de letra",
    decreaseFontSize: "Reducir tamaño de letra",
    continuousScroll: "Desplazamiento continuo",
    fullScreen: "Pantalla completa",
    exitFullScreen: "Salir de pantalla completa",
    readingToolbar: "Barra de lectura",
    readingControls: "Controles de lectura",
    readingStatus: "Estado de lectura",
    moreOptions: "Más opciones de lectura",
    scrubber: "Posición en el documento",
    previousChapter: "Capítulo anterior",
    nextChapter: "Capítulo siguiente",
    statusBar: "Barra de estado",
    statusPage: "p. {{page}} de {{count}}",
    statusPercent: "{{percent}}%",
    statusChapterLeft: "{{minutes}} min restantes del capítulo",
    statusBookLeft: "{{minutes}} min restantes del libro",
    scrubberPage: "Página {{page}} de {{count}}",
    withChapter: "{{position}}, {{chapter}}",
    titleDetail: "{{author}} · {{chapter}}",
    tapZoneLayout: "Zonas táctiles",
    tapZoneHint: "La página de fondo muestra qué hace cada zona. El centro siempre abre el menú.",
    tapZonePreview: "Vista previa de las zonas táctiles",
    tapZoneSides: "Lados (predeterminado)",
    tapZoneUpDown: "Arriba/abajo",
    tapZoneRight: "Mano derecha",
    tapZoneLeft: "Mano izquierda",
    tapZoneOff: "Desactivadas",
    tapZoneBack: "Atrás",
    tapZoneForward: "Adelante",
    tapZoneMenu: "Menú",
    tapZoneSwipes: "Deslizar pasa páginas en todas las disposiciones salvo Desactivadas.",
    tapZoneOffNote:
      "Desactivadas: tocar y deslizar no pasan páginas. Usa las teclas o la barra inferior.",
    tapZoneVolumeKeys:
      "En Android, las teclas de volumen pasan páginas mientras Reader está en pantalla.",
    done: "Listo",
    readingTheme: "Tema de lectura",
    readingThemeLight: "Claro",
    readingThemeSepia: "Sepia",
    readingThemeDark: "Oscuro",
    readingThemeBlack: "Negro",
    readingThemeName: "Tema de lectura {{theme}}",
    readingThemeScope: "Igual para todos los Documentos",
    textSettings: "Ajustes de texto",
    textScope: "Aplicar a",
    textScopeAll: "Todos los Documentos",
    textScopeDocument: "Este Documento",
    textScopeAllNote: "Todo Documento sin ajustes propios sigue estos.",
    textScopeDocumentNote: "{{title}} usa sus propios ajustes.",
    textScopeReset: "Volver a Todos los Documentos",
    textFont: "Fuente",
    textPublisher: "Editorial",
    fontRow: "Fuente, {{font}}",
    fontBack: "Volver a Ajustes de texto",
    fontBundled: "Incluidas",
    fontSystem: "Sistema",
    fontYours: "Tus fuentes",
    fontPublisher: "Fuente de la editorial",
    fontPublisherNote: "La fuente que fija el libro",
    fontPublisherNamed: "La fuente que fija el libro · {{font}} en {{title}}",
    fontLiterataNote: "Con serifa, hecha para leer largo rato",
    fontAtkinsonNote: "Sin serifa, con letras que nunca se parecen",
    fontDyslexicNote: "Letras con peso para lectores con dislexia",
    fontMonoNote: "Monoespaciada",
    fontSystemSerif: "Serifa del sistema",
    fontSystemSerifNote: "La fuente con serifa de este dispositivo",
    fontSystemSans: "Sin serifa del sistema",
    fontSystemSansNote: "La fuente sin serifa de este dispositivo",
    fontFile: "{{file}} · {{size}} KB",
    fontRemove: "Quitar {{font}}",
    fontImport: "Importar archivo de fuente…",
    fontImportNote:
      "TTF, OTF o WOFF2. Se guarda en este dispositivo, no en las Copias de seguridad.",
    fontImporting: "Importando fuente…",
    fontImportError: "Este archivo no es una fuente que Reader pueda leer.",
    fontFallback:
      "Si un Documento usa una fuente que ya no está en este dispositivo, se abre con la fuente de la editorial.",
    textSize: "Tamaño",
    textSizeSmaller: "Texto más pequeño",
    textSizeLarger: "Texto más grande",
    textPixels: "{{value}} px",
    textLineHeight: "Interlineado",
    textMargins: "Márgenes",
    textAlignment: "Alineación",
    textAlignLeft: "Izquierda",
    textAlignJustify: "Justificado",
    textHyphenation: "Separación silábica",
    textParagraphSpacing: "Espacio entre párrafos",
    textSpacingNone: "Ninguno",
    textSpacingSpaced: "Amplio",
    publisherStyles: "Estilos de la editorial",
    publisherStylesNote: "Desactivado, el libro se lee solo con tus ajustes",
    customStyle: "Estilo personalizado",
    customStyleRow: "Estilo personalizado, {{rules}}",
    customStyleNone: "Ninguno",
    customStyleRule: "{{count}} regla",
    customStyleRules: "{{count}} reglas",
    customStyleClose: "Cerrar Estilo personalizado",
    customStyleSnippets: "Fragmentos",
    customStyleSnippetIndents: "Sin sangría de primera línea",
    customStyleSnippetLeft: "Alinear el texto a la izquierda",
    customStyleSnippetDropCaps: "Quitar las letras capitulares",
    customStyleSnippetFonts: "Ignorar las fuentes de la editorial",
    customStyleSnippetLineHeight: "Interlineado normal",
    customStyleFileAll: "Estilo personalizado para todos los Documentos",
    customStyleFileDocument: "Estilo personalizado para {{title}}",
    customStyleLine: "CSS · {{count}} línea",
    customStyleLines: "CSS · {{count}} líneas",
    customStyleRemoved: "{{count}} url() eliminada",
    customStyleRemovedMany: "{{count}} url() eliminadas",
    customStyleOnLine: "en la línea {{lines}}.",
    customStyleOnLines: "en las líneas {{lines}}.",
    customStyleNetwork: "El Estilo personalizado no puede cargar nada de la red.",
    customStyleOrder:
      "Se aplica después de los Estilos de la editorial y tus ajustes de texto, así que estas reglas ganan.",
    customStyleRevert: "Revertir",
    codeView: "Vista de código",
    codeViewClose: "Cerrar Vista de código",
    codeViewReadOnly: "Solo lectura",
    codeViewVersion: "Versión",
    codeViewFile: "Como en el archivo",
    codeViewShown: "Como se muestra",
    codeViewCopy: "Copiar",
    codeViewSource: "Fuente",
    codeViewMarkup: "Marcado",
    codeViewStyles: "Estilos",
    codeViewFileCaption: "Exactamente como lo tiene el archivo. Aquí no se puede cambiar nada.",
    codeViewShownCaption:
      "Lo que Reader dibuja tras limpiar la sección: sin scripts y con los estilos limitados a la página.",
    codeViewFileLabel: "{{source}}, como en el archivo",
    codeViewShownLabel: "{{source}}, como se muestra",
    codeViewUnavailable: "No se pudo leer la fuente de esta sección.",
    bookmarkAdd: "Añadir marcador",
    bookmarkRemove: "Quitar marcador",
    bookmarkTitle: "Marcador (B)",
    sidePanel: "Panel lateral",
    sidePanelToggle: "Contenido, marcadores y subrayados",
    bookmarks: "Marcadores",
    bookmarksCountOne: "{{count}} marcador · el más reciente primero",
    bookmarksCountOther: "{{count}} marcadores · los más recientes primero",
    bookmarksEmpty: "Aún no hay marcadores. Pulsa B para añadir uno.",
    bookmarksError: "No se pudieron cargar los marcadores.",
    bookmarksHint: "Pulsa B para añadir o quitar un marcador en esta página.",
    bookmarkRemoveNamed: "Quitar marcador, {{where}}",
    bookmarkHere: "{{where}} · aquí",
    bookmarkToday: "Hoy",
    bookmarkYesterday: "Ayer",
    highlights: "Subrayados",
    highlightsFilter: "Filtrar por color",
    highlightsAll: "Todos",
    highlightsCountOne: "{{count}} subrayado · {{notes}} con notas",
    highlightsCountOther: "{{count}} subrayados · {{notes}} con notas",
    highlightsEmpty: "Aún no hay subrayados. Selecciona texto y elige un color en el menú.",
    highlightsError: "No se pudieron cargar los subrayados.",
    highlightsNoMatch: "No hay subrayados en {{color}}.",
    highlightsSendToNote: "Enviar a una nota",
    highlightsExport: "Exportar Markdown",
    bookmarkPage: "p. {{page}}",
    bookmarkPercent: "{{percent}} %",
    selectionMenu: "Selección",
    highlightGroup: "Subrayar",
    highlightWith: "Subrayar en {{color}}",
    colorYellow: "Amarillo",
    colorGreen: "Verde",
    colorBlue: "Azul",
    colorPink: "Rosa",
    colorPurple: "Morado",
    selectionNote: "Nota",
    selectionCopy: "Copiar",
    selectionLookUp: "Buscar palabra",
    lookUpTitle: "Buscar palabra",
    lookUpClose: "Cerrar Buscar palabra",
    lookUpFromDocument: "{{language}} · del idioma del documento",
    lookUpFromApp: "{{language}} · del idioma de la app",
    lookUpLoading: "Cargando…",
    lookUpNotFound: "No se encontró definición",
    lookUpAttribution: "Definiciones de Wiktionary, CC BY-SA.",
    lookUpWiktionary: "Ver en Wiktionary",
    lookUpCopy: "Copiar palabra",
    selectionFind: "Buscar en el documento",
    highlightTitle: "Subrayado",
    highlightColor: "Color",
    highlightNote: "Nota",
    highlightDelete: "Eliminar subrayado",
    highlightCancel: "Cancelar",
    highlightSave: "Guardar",
  },
};

const WHEEL_PAGE_THRESHOLD = 50;
const WHEEL_GESTURE_GAP_MS = 180;

function el(id: string): any {
  return document.getElementById(id);
}

const hostWindow = window as Window & { maibuk?: { port?: MessagePort } };
const port = hostWindow.maibuk && hostWindow.maibuk.port;
const protocol = createFrameProtocol(port);
let readingSpeed: number | null = null;
const readingActivity = port ? watchReadingActivity((message) => protocol.post(message)) : null;
const { post, requestBytes, requestZipList, requestZipEntry } = protocol;
const archive = createArchive({ requestZipList, requestZipEntry });
const meta = createMeta({
  post,
  pdf: () => pdf.document(),
  document: () => currentDocument,
  format: () => documentFormat,
  comicFiles: () => comic.files(),
  archive,
  isPageMode,
  mediaTypeFor: (name) => sanitizer.mediaTypeFor(name),
});
const covers = createCovers({
  post,
  requestBytes,
  requestZipList,
  requestZipEntry,
  importFoliate: (source) => importFoliate(source),
  importPdfjs,
  mediaTypeFor: (name) => sanitizer.mediaTypeFor(name),
});
const positionEngine = createPosition({
  post,
  debounceMs: positionDebounceMs,
  hasDocument,
  flowing: () => mode === "flow",
  flow: () => flowEngine.state(),
  flowCfi: () => flowEngine.flowCfi(),
  sections: () => (currentDocument ? currentDocument.sections.length : null),
  pageIndex: () => pageIndex,
  zoom: () => zoomSetting,
  pdfPageCount: () => pdf.pageCount(),
  sectionWords: (index) => flowEngine.sectionWords(index),
  pageWords: (index) => (pdf.isOpen() ? pdf.pageWords(index) : flowEngine.sectionWords(index)),
});
let searchBar: HTMLElement | null = null;
let searchInput: HTMLInputElement | null = null;
let searchStatus: HTMLElement | null = null;
let searchPreviousButton: HTMLElement | null = null;
let searchNextButton: HTMLElement | null = null;
let searchCloseButton: HTMLElement | null = null;
let contentsPanel: HTMLElement | null = null;
let contentsTree: HTMLElement | null = null;
const viewer = el("viewer");
const stage = el("stage");

const contents = createContents({
  panel: () => contentsPanel,
  button: () => null,
  tree: () => contentsTree,
  t: (key) => t(key),
  pdf: () => pdf.document(),
  document: () => currentDocument,
  flowing: () => mode === "flow",
  goToPage,
  goToFlowSection,
});

const find = createFind({
  bar: () => searchBar,
  input: () => searchInput,
  status: () => searchStatus,
  toggle: () => null,
  nextButton: () => searchNextButton,
  previousButton: () => searchPreviousButton,
  closeButton: () => searchCloseButton,
  t: (key, values) => t(key, values),
  flowing: () => mode === "flow",
  destroyed: () => destroyed,
  pdf: () => pdf.document(),
  document: () => currentDocument,
  foliate: () => foliate,
  flow: () => flowEngine.state(),
  pages: () => pdf.pages(),
  stage: () => stage,
  textNodes,
  now: () => nowMs(),
  goToPage,
  loadFlowSection,
  applyFlowPage,
  pageForCharOffset,
  schedulePosition: () => positionEngine.schedule(),
});

const comic = createComic({
  archive,
  mediaTypeFor: (name) => sanitizer.mediaTypeFor(name),
  title: () => (entry ? entry.title : ""),
  documentOpen: () => currentDocument != null,
  destroyed: () => destroyed,
  generation: () => viewGeneration,
  beginGeneration: () => ++viewGeneration,
  pageIndex: () => pageIndex,
  zoom: () => zoomSetting,
  stage: () => stage,
  viewer: () => viewer,
  setScale: (scale) => {
    currentScale = scale;
  },
  updateIndicator,
  schedulePosition: () => positionEngine.schedule(),
  showZoom: (scale) => {
    bridge.setZoomLevel(t("zoomLevel", { percent: Math.round(scale * 100) }));
  },
  fail: (error) => failDocument(error),
  reportPrefetchFailure: (error, index) => {
    console.warn(`Comic prefetch failed for page ${index}`, error);
  },
  maxCachedPages: MAX_CACHED_PAGES,
});

let language = "en";
let appearance: Appearance = DEFAULT_APPEARANCE;
let providedLabels: FrameLabels | null = null;
let entry: FrameEntry | null = null;
let settings: ReaderSettings = {
  fontSize: 100,
  lineWidth: "medium",
  pdfFit: "width",
  pdfLayout: "single",
  statusBar: true,
};
let textOverride: TextSettings | null = null;
let textScope: TextScope = "all";
let importedFonts: FrameFont[] = [];
const loadedFonts = new Set<string>();
const goneFonts = new Set<string>();
const readingFonts = new Set<string>();
let fontPicker = false;
let fontImport: "idle" | "running" | "error" = "idle";
let position: ReadingPosition | null = null;
let fileSize = 0;

let pageIndex = 0;
let zoomSetting: FrameZoom = "width";
let currentScale = 1;
let destroyed = false;
let viewGeneration = 0;
let resizeTimer = 0;
let passwordResolver: ((value: string | undefined) => void) | null = null;

let foliate: any = null;
let purify: any = null;
let currentDocument: any = null;
let mode: "pdf" | "flow" | "fixed" | "comic" = "pdf";
let documentFormat: string = "";

let wheelCarry = 0;
let lastWheelAt = 0;
let wheelTurned = false;

let pageLabels: string[] | null = null;

let shelfOpenDocumentId: string | null = null;
let shelfSelectedDocumentId: string | null = null;

const READING_COMMANDS: ReadonlySet<string> = new Set([
  "nextPage",
  "previousPage",
  "firstPage",
  "lastPage",
  "findInDocument",
  "toggleContents",
  "toggleBookmark",
  "showBookmarks",
  "showHighlights",
  "sendHighlightsToNote",
  "exportHighlights",
  "highlightSelection",
  "noteSelection",
  "lookUpSelection",
  "zoomIn",
  "zoomOut",
  "fitWidth",
  "fitPage",
  "increaseFontSize",
  "decreaseFontSize",
  "toggleContinuousScroll",
  "toggleReadingBars",
  "toggleFullScreen",
  "previousChapter",
  "nextChapter",
  "toggleStatusBar",
  "chooseTapZoneLayout",
  "textSettings",
  "chooseFont",
  "importFont",
  "customStyle",
  "codeView",
]);

let chrome: ChromeState = {
  view: "document",
  labels: labelsFromStrings(),
  toolbar: {
    pdf: false,
    fitWidthPressed: true,
    fitPagePressed: false,
    layoutPressed: false,
    fullscreenAvailable: fullscreenAvailable(),
    fullscreen: false,
    flowing: false,
  },
  pageIndicator: "",
  reading: {
    title: "",
    author: "",
    chapters: [],
    chapter: null,
    progress: null,
    timeLeft: null,
    statusBar: true,
    tapZones: "sides",
    tapZonePicker: false,
    volumeKeys: false,
    readingTheme: "light",
    eink: false,
    textSettings: false,
    reflowable: false,
    textScope: "all",
    text: textSettingsOf({}),
    fontPicker: false,
    customStyle: false,
    codeView: false,
    codeViewState: null,
    customStyleReport: { css: "", rules: 0, removed: [] },
    fonts: [],
    fontImport: "idle",
    fontFallback: false,
    publisherFont: null,
    bars: false,
    bookmarks: [],
    bookmarkHere: null,
    highlightGroups: [],
    sidePanel: "contents",
    selectionMenu: null,
    highlightEditor: null,
    lookUp: null,
    previousChapter: false,
    nextChapter: false,
  },
  zoomLevel: "100%",
  message: { hidden: true, text: "", error: false },
  password: { visible: false, wrong: false },
  surfaces: { contentsOpen: false, findOpen: false, focus: null },
  sidePanelFocusRequest: null,
  shelf: { status: "loading", entries: [] },
  shelfLabels: null,
  shelfNotice: null,
  shelfRemoval: null,
  menuDocumentId: null,
  focusDocumentId: null,
  shelfView: defaultShelfView(),
  language: "en",
  shelfSearchRequest: 0,
  shelfOptionsRequest: 0,
  shelfCollectionRequest: null,
  importState: null,
  importReportRequest: 0,
  shelfTab: "shelf",
  readingStats: undefined,
  documentStatsId: null,
};

const chromeListeners = new Set<(state: ChromeState) => void>();

function publishChrome(next: ChromeState) {
  chrome = next;
  for (const listener of chromeListeners) listener(next);
}

const bridge: FrameBridge = {
  current: () => chrome,
  subscribe(listener) {
    chromeListeners.add(listener);
    return () => {
      chromeListeners.delete(listener);
    };
  },
  setView(view) {
    publishChrome({ ...chrome, view });
  },
  setLabels(labels) {
    publishChrome({ ...chrome, labels });
  },
  setShelf(shelf) {
    publishChrome({ ...chrome, shelf });
  },
  setShelfLabels(shelfLabels) {
    publishChrome({ ...chrome, shelfLabels });
  },
  setShelfNotice(shelfNotice) {
    publishChrome({ ...chrome, shelfNotice });
  },
  setShelfRemoval(shelfRemoval) {
    publishChrome({ ...chrome, shelfRemoval });
  },
  setMenuDocumentId(menuDocumentId) {
    publishChrome({ ...chrome, menuDocumentId });
  },
  setFocusDocumentId(focusDocumentId) {
    publishChrome({ ...chrome, focusDocumentId });
  },
  setShelfView(shelfView) {
    publishChrome({ ...chrome, shelfView });
  },
  setLanguage(nextLanguage) {
    publishChrome({ ...chrome, language: nextLanguage });
  },
  setShelfTab(shelfTab) {
    publishChrome({ ...chrome, shelfTab, menuDocumentId: null });
  },
  setDocumentStatsId(documentStatsId) {
    publishChrome({ ...chrome, documentStatsId, menuDocumentId: null });
  },
  requestShelfSearch() {
    publishChrome({ ...chrome, shelfSearchRequest: chrome.shelfSearchRequest + 1 });
  },
  requestShelfOptions() {
    publishChrome({ ...chrome, shelfOptionsRequest: chrome.shelfOptionsRequest + 1 });
  },
  requestShelfCollection(command) {
    const serial = (chrome.shelfCollectionRequest?.serial ?? 0) + 1;
    publishChrome({ ...chrome, shelfCollectionRequest: { command, serial } });
  },
  setImportState(importState) {
    publishChrome({ ...chrome, importState });
  },
  requestImportReport() {
    publishChrome({ ...chrome, importReportRequest: chrome.importReportRequest + 1 });
  },
  setToolbar(toolbar) {
    publishChrome({ ...chrome, toolbar });
  },
  setPageIndicator(pageIndicator) {
    publishChrome({ ...chrome, pageIndicator });
  },
  setReading(reading) {
    publishChrome({ ...chrome, reading });
  },
  setZoomLevel(zoomLevel) {
    publishChrome({ ...chrome, zoomLevel });
  },
  setMessage(message) {
    publishChrome({ ...chrome, message });
  },
  setPassword(password) {
    publishChrome({ ...chrome, password });
  },
  setSurfaces(surfaces) {
    publishChrome({ ...chrome, surfaces });
  },
  actions: {
    back: () => leave(),
    toggleContents: () => showSidePanel("contents"),
    openFind: () => find.open(),
    zoomIn: () => zoomBy(1.1),
    zoomOut: () => zoomBy(1 / 1.1),
    fitWidth: () => setZoom("width"),
    fitPage: () => setZoom("page"),
    toggleContinuous: () => pdf.toggleContinuous(),
    toggleFullscreen: () => toggleFullscreen(),
    previousPage: () => previousPage(),
    nextPage: () => nextPage(),
    toggleBars: () => setBars(!barsShown),
    seek: (value) => seek(value),
    previousChapter: () => goToChapter(-1),
    nextChapter: () => goToChapter(1),
    toggleStatusBar: () => toggleStatusBar(),
    openTapZones: () => setTapZonePicker(true),
    closeTapZones: () => setTapZonePicker(false),
    setTapZones: (layout) => setTapZones(layout),
    setReadingTheme: (theme) => setReadingTheme(theme),
    openTextSettings: () => setTextSettings(true),
    closeTextSettings: () => setTextSettings(false),
    setTextSetting: (patch) => setTextSetting(patch),
    setFontPicker: (open) => setFontPicker(open),
    importFont: () => importFont(),
    removeFont: (id) => post({ kind: "font-remove", fontId: id }),
    setTextScope: (scope) => setTextScope(scope),
    resetTextOverride: () => resetTextOverride(),
    openCustomStyle: () => setCustomStyleOpen(true),
    openCodeView: () => setCodeViewOpen(true),
    closeCodeView: () => setCodeViewOpen(false),
    toggleBookmark: () => toggleBookmark(),
    jumpToBookmark: (id) => jumpToBookmark(id),
    removeBookmark: (id) => removeBookmark(id),
    openHighlight: (id) => openHighlight(id),
    sendHighlightsToNote: () => sendHighlights("note"),
    exportHighlights: () => sendHighlights("markdown"),
    setSidePanel: (tab) => {
      sidePanel = tab;
      publishReading();
    },
    sidePanelDrawn: (request) => {
      if (chrome.sidePanelFocusRequest !== request) return;
      if (request.token <= landedSidePanelFocusToken) return;
      landedSidePanelFocusToken = request.token;
      landSidePanelFocus(request.tab);
    },
    copyText: (text) => post({ kind: "copy-text", text }),
    highlightSelection: (color) => highlightSelection(color),
    noteSelection: () => noteSelection(),
    copySelection: () => {
      const stretch = takeSelection();
      if (stretch) post({ kind: "copy-text", text: stretch.raw });
    },
    lookUpSelection: () => lookUpSelection(),
    closeLookUp: () => {
      lookUp = null;
      lookUpGeneration += 1;
      publishReading();
    },
    openLookUpPage: () => {
      if (lookUp) post({ kind: "lookup-page", word: lookUp.word, language: lookUp.language });
    },
    copyLookUpWord: () => {
      if (lookUp) post({ kind: "copy-text", text: lookUp.word });
    },
    findSelection: () => {
      const stretch = takeSelection();
      if (stretch) find.open(stretch.text);
    },
    closeSelectionMenu: () => closeSelectionMenu(),
    saveHighlight: (color, note) => saveHighlight(color, note),
    deleteHighlight: () => deleteHighlight(),
    closeHighlightEditor: () => {
      highlightEditor = null;
      publishReading();
    },
    closeCustomStyle: () => setCustomStyleOpen(false),
    setCustomStyle: (css) => setCustomStyle(css),
    revertCustomStyle: () => {
      setCustomStyle(customStyleOpened);
      flushCustomStyle();
    },
    submitPassword: (value) => onPasswordSubmit(value),
    openDocumentStats: () => runCommand("documentStats"),
    shelfCommand: (id, documentId) => {
      if (id === "openDocument" && documentId !== undefined) {
        shelfOpenDocumentId = documentId;
      }
      if (documentId === undefined) post({ kind: "shelf-command", id });
      else post({ kind: "shelf-command", id, documentId });
    },
    shelfSelect: (documentId) => {
      shelfSelectedDocumentId = documentId;
      post({ kind: "shelf-select", documentId });
    },
    shelfRemove: (documentId) => {
      post({ kind: "shelf-remove", documentId });
    },
    shelfViewChange: (settings) => {
      bridge.setShelfView(settings);
      post({ kind: "shelf-view", settings });
    },
    shelfCollection: (message) => {
      post(message);
    },
    shelfImport: (message) => {
      post(message);
    },
  },
};

let surfacesObserver: MutationObserver | null = null;
let focusToken = 0;

function surfacesFromDom() {
  return {
    contentsOpen: Boolean(contentsPanel && !contentsPanel.hidden),
    findOpen: Boolean(searchBar && !searchBar.hidden),
  };
}

function publishSurfaces(options: { suppressFocus?: boolean } = {}) {
  const open = surfacesFromDom();
  const before = chrome.surfaces;
  if (open.contentsOpen === before.contentsOpen && open.findOpen === before.findOpen) return;
  let focus = before.focus;
  if (!options.suppressFocus) {
    if (before.contentsOpen && !open.contentsOpen) {
      focus = { target: "contents", token: ++focusToken };
    } else if (before.findOpen && !open.findOpen) {
      focus = { target: "find", token: ++focusToken };
    }
  }
  bridge.setSurfaces({ ...open, focus });
}

function adoptSurfaces() {
  searchBar = el("search-bar");
  searchInput = el("search-input") as HTMLInputElement | null;
  searchStatus = el("search-status");
  searchPreviousButton = el("search-previous");
  searchNextButton = el("search-next");
  searchCloseButton = el("search-close");
  contentsPanel = el("contents");
  contentsTree = el("contents-tree");
  publishSurfaces();
  surfacesObserver?.disconnect();
  surfacesObserver = new MutationObserver(() => publishSurfaces());
  for (const node of [contentsPanel, searchBar]) {
    if (node) surfacesObserver.observe(node, { attributes: true, attributeFilter: ["hidden"] });
  }
}

function hideMessage() {
  bridge.setMessage({ ...chrome.message, hidden: true });
}

const pdf = createPdf({
  stage: () => stage,
  viewer: () => viewer,
  settings: () => readingSettings(),
  saveSettings: (next) => storeSettings(next),
  requestBytes,
  abortReads: (reason) => protocol.abortReads(reason),
  fileSize: () => fileSize,
  destroyed: () => destroyed,
  generation: () => viewGeneration,
  beginGeneration: () => ++viewGeneration,
  pageIndex: () => pageIndex,
  setPage: (index) => {
    pageIndex = index;
  },
  zoom: () => zoomSetting,
  setZoomSetting: (zoom) => {
    zoomSetting = zoom;
  },
  setScale: (scale) => {
    currentScale = scale;
  },
  updateIndicator,
  updateControls,
  updateFindStatus: () => find.updateStatus(),
  revealPdfMatch: () => find.revealPdfMatch(),
  paintPdfMatches: (container, index) => find.paintPdfMatches(container, index),
  paintHighlights: (container, index) => paintPdfHighlights(container, index),
  schedulePosition: () => positionEngine.schedule(),
  showZoom: (percent) => {
    bridge.setZoomLevel(t("zoomLevel", { percent }));
  },
  showOutline: (outline) => {
    contents.show(outline);
    void refreshChapters();
  },
  setPageLabels: (labels) => {
    pageLabels = labels;
  },
  showStage: () => {
    stage.hidden = false;
    hideMessage();
    bridge.setPassword({ visible: false, wrong: false });
  },
  sendMeta: () => {
    void meta.send();
  },
  passwordOpen: () => chrome.password.visible,
  requestPassword,
  handleLoadError,
});

function t(key: string, values?: Record<string, string | number>): string {
  const base = STRINGS[language.split(/[-_]/)[0]] || STRINGS.en;
  const merged = Object.assign({}, base, providedLabels || {});
  const template = typeof merged[key] === "string" ? merged[key] : key;
  return values ? fill(template, values) : template;
}

function labelsFromStrings(): ChromeLabels {
  return {
    stats: providedLabels?.stats ?? {},
    back: t("back"),
    contents: t("contents"),
    find: t("find"),
    previousPage: t("previousPage"),
    nextPage: t("nextPage"),
    zoomIn: t("zoomIn"),
    zoomOut: t("zoomOut"),
    increaseFontSize: t("increaseFontSize"),
    decreaseFontSize: t("decreaseFontSize"),
    fitWidth: t("fitWidth"),
    fitPage: t("fitPage"),
    continuousScroll: t("continuousScroll"),
    fullScreen: t("fullScreen"),
    exitFullScreen: t("exitFullScreen"),
    readingToolbar: t("readingToolbar"),
    readingControls: t("readingControls"),
    readingStatus: t("readingStatus"),
    moreOptions: t("moreOptions"),
    scrubber: t("scrubber"),
    previousChapter: t("previousChapter"),
    nextChapter: t("nextChapter"),
    statusBar: t("statusBar"),
    statusPage: t("statusPage"),
    statusPercent: t("statusPercent"),
    statusChapterLeft: t("statusChapterLeft"),
    statusBookLeft: t("statusBookLeft"),
    scrubberPage: t("scrubberPage"),
    withChapter: t("withChapter"),
    titleDetail: t("titleDetail"),
    tapZoneLayout: t("tapZoneLayout"),
    tapZoneHint: t("tapZoneHint"),
    tapZonePreview: t("tapZonePreview"),
    tapZoneSides: t("tapZoneSides"),
    tapZoneUpDown: t("tapZoneUpDown"),
    tapZoneRight: t("tapZoneRight"),
    tapZoneLeft: t("tapZoneLeft"),
    tapZoneOff: t("tapZoneOff"),
    tapZoneBack: t("tapZoneBack"),
    tapZoneForward: t("tapZoneForward"),
    tapZoneMenu: t("tapZoneMenu"),
    tapZoneSwipes: t("tapZoneSwipes"),
    tapZoneOffNote: t("tapZoneOffNote"),
    tapZoneVolumeKeys: t("tapZoneVolumeKeys"),
    done: t("done"),
    readingTheme: t("readingTheme"),
    readingThemeLight: t("readingThemeLight"),
    readingThemeSepia: t("readingThemeSepia"),
    readingThemeDark: t("readingThemeDark"),
    readingThemeBlack: t("readingThemeBlack"),
    readingThemeName: t("readingThemeName"),
    readingThemeScope: t("readingThemeScope"),
    textSettings: t("textSettings"),
    textScope: t("textScope"),
    textScopeAll: t("textScopeAll"),
    textScopeDocument: t("textScopeDocument"),
    textScopeAllNote: t("textScopeAllNote"),
    textScopeDocumentNote: t("textScopeDocumentNote"),
    textScopeReset: t("textScopeReset"),
    textFont: t("textFont"),
    textPublisher: t("textPublisher"),
    fontRow: t("fontRow"),
    fontBack: t("fontBack"),
    fontBundled: t("fontBundled"),
    fontSystem: t("fontSystem"),
    fontYours: t("fontYours"),
    fontPublisher: t("fontPublisher"),
    fontPublisherNote: t("fontPublisherNote"),
    fontPublisherNamed: t("fontPublisherNamed"),
    fontLiterataNote: t("fontLiterataNote"),
    fontAtkinsonNote: t("fontAtkinsonNote"),
    fontDyslexicNote: t("fontDyslexicNote"),
    fontMonoNote: t("fontMonoNote"),
    fontSystemSerif: t("fontSystemSerif"),
    fontSystemSerifNote: t("fontSystemSerifNote"),
    fontSystemSans: t("fontSystemSans"),
    fontSystemSansNote: t("fontSystemSansNote"),
    fontFile: t("fontFile"),
    fontRemove: t("fontRemove"),
    fontImport: t("fontImport"),
    fontImportNote: t("fontImportNote"),
    fontImporting: t("fontImporting"),
    fontImportError: t("fontImportError"),
    fontFallback: t("fontFallback"),
    textSize: t("textSize"),
    textSizeSmaller: t("textSizeSmaller"),
    textSizeLarger: t("textSizeLarger"),
    textPixels: t("textPixels"),
    textLineHeight: t("textLineHeight"),
    textMargins: t("textMargins"),
    textAlignment: t("textAlignment"),
    textAlignLeft: t("textAlignLeft"),
    textAlignJustify: t("textAlignJustify"),
    textHyphenation: t("textHyphenation"),
    textParagraphSpacing: t("textParagraphSpacing"),
    textSpacingNone: t("textSpacingNone"),
    textSpacingSpaced: t("textSpacingSpaced"),
    publisherStyles: t("publisherStyles"),
    publisherStylesNote: t("publisherStylesNote"),
    customStyle: t("customStyle"),
    customStyleRow: t("customStyleRow"),
    customStyleNone: t("customStyleNone"),
    customStyleRule: t("customStyleRule"),
    customStyleRules: t("customStyleRules"),
    customStyleClose: t("customStyleClose"),
    customStyleSnippets: t("customStyleSnippets"),
    customStyleSnippetIndents: t("customStyleSnippetIndents"),
    customStyleSnippetLeft: t("customStyleSnippetLeft"),
    customStyleSnippetDropCaps: t("customStyleSnippetDropCaps"),
    customStyleSnippetFonts: t("customStyleSnippetFonts"),
    customStyleSnippetLineHeight: t("customStyleSnippetLineHeight"),
    customStyleFileAll: t("customStyleFileAll"),
    customStyleFileDocument: t("customStyleFileDocument"),
    customStyleLine: t("customStyleLine"),
    customStyleLines: t("customStyleLines"),
    customStyleRemoved: t("customStyleRemoved"),
    customStyleRemovedMany: t("customStyleRemovedMany"),
    customStyleOnLine: t("customStyleOnLine"),
    customStyleOnLines: t("customStyleOnLines"),
    customStyleNetwork: t("customStyleNetwork"),
    customStyleOrder: t("customStyleOrder"),
    customStyleRevert: t("customStyleRevert"),
    codeView: t("codeView"),
    codeViewClose: t("codeViewClose"),
    codeViewReadOnly: t("codeViewReadOnly"),
    codeViewVersion: t("codeViewVersion"),
    codeViewFile: t("codeViewFile"),
    codeViewShown: t("codeViewShown"),
    codeViewCopy: t("codeViewCopy"),
    codeViewSource: t("codeViewSource"),
    codeViewMarkup: t("codeViewMarkup"),
    codeViewStyles: t("codeViewStyles"),
    codeViewFileCaption: t("codeViewFileCaption"),
    codeViewShownCaption: t("codeViewShownCaption"),
    codeViewFileLabel: t("codeViewFileLabel"),
    codeViewShownLabel: t("codeViewShownLabel"),
    codeViewUnavailable: t("codeViewUnavailable"),
    bookmarkAdd: t("bookmarkAdd"),
    bookmarkRemove: t("bookmarkRemove"),
    bookmarkTitle: t("bookmarkTitle"),
    sidePanel: t("sidePanel"),
    sidePanelToggle: t("sidePanelToggle"),
    bookmarks: t("bookmarks"),
    bookmarksCountOne: t("bookmarksCountOne"),
    bookmarksCountOther: t("bookmarksCountOther"),
    bookmarksEmpty: t("bookmarksEmpty"),
    bookmarksError: t("bookmarksError"),
    bookmarksHint: t("bookmarksHint"),
    bookmarkRemoveNamed: t("bookmarkRemoveNamed"),
    bookmarkHere: t("bookmarkHere"),
    bookmarkToday: t("bookmarkToday"),
    bookmarkYesterday: t("bookmarkYesterday"),
    highlights: t("highlights"),
    highlightsFilter: t("highlightsFilter"),
    highlightsAll: t("highlightsAll"),
    highlightsCountOne: t("highlightsCountOne"),
    highlightsCountOther: t("highlightsCountOther"),
    highlightsEmpty: t("highlightsEmpty"),
    highlightsError: t("highlightsError"),
    highlightsNoMatch: t("highlightsNoMatch"),
    highlightsSendToNote: t("highlightsSendToNote"),
    highlightsExport: t("highlightsExport"),
    bookmarkPage: t("bookmarkPage"),
    bookmarkPercent: t("bookmarkPercent"),
    selectionMenu: t("selectionMenu"),
    highlightGroup: t("highlightGroup"),
    highlightWith: t("highlightWith"),
    colorYellow: t("colorYellow"),
    colorGreen: t("colorGreen"),
    colorBlue: t("colorBlue"),
    colorPink: t("colorPink"),
    colorPurple: t("colorPurple"),
    selectionNote: t("selectionNote"),
    selectionCopy: t("selectionCopy"),
    selectionLookUp: t("selectionLookUp"),
    lookUpTitle: t("lookUpTitle"),
    lookUpClose: t("lookUpClose"),
    lookUpFromDocument: t("lookUpFromDocument"),
    lookUpFromApp: t("lookUpFromApp"),
    lookUpLoading: t("lookUpLoading"),
    lookUpNotFound: t("lookUpNotFound"),
    lookUpAttribution: t("lookUpAttribution"),
    lookUpWiktionary: t("lookUpWiktionary"),
    lookUpCopy: t("lookUpCopy"),
    selectionFind: t("selectionFind"),
    highlightTitle: t("highlightTitle"),
    highlightColor: t("highlightColor"),
    highlightNote: t("highlightNote"),
    highlightDelete: t("highlightDelete"),
    highlightCancel: t("highlightCancel"),
    highlightSave: t("highlightSave"),
    passwordTitle: t("passwordTitle"),
    passwordLabel: t("passwordLabel"),
    passwordSubmit: t("passwordSubmit"),
    passwordWrong: t("passwordWrong"),
    searchPlaceholder: t("searchPlaceholder"),
    searchNext: t("searchNext"),
    searchPrevious: t("searchPrevious"),
    searchClose: t("searchClose"),
  };
}

function setLabels() {
  document.documentElement.lang = language;
  bridge.setLabels(labelsFromStrings());
  updateIndicator();
  if (searchBar && !searchBar.hidden) find.updateStatus();
}

const appearanceListeners = new Set<(next: Appearance) => void>();

function applyAppearance(next: Appearance) {
  appearance = next;
  applyReadingTheme();
  for (const listener of appearanceListeners) listener(next);
  repaintHighlights();
  if (hasDocument()) publishReading();
}

function applyReadingTheme() {
  const root = document.documentElement;
  if (chrome.view === "document") {
    root.dataset.readingTheme = shownReadingTheme(settings.readingTheme, appearance.eink);
  } else delete root.dataset.readingTheme;
}

function subscribeAppearance(listener: (next: Appearance) => void): () => void {
  appearanceListeners.add(listener);
  return () => appearanceListeners.delete(listener);
}

function updateControls() {
  const open = hasDocument();
  const doc = pdf.document();
  const flowing = mode === "flow" && !doc;
  document.body.dataset.mode = doc ? "pdf" : open ? mode : "";
  bridge.setToolbar({
    pdf: Boolean(doc),
    fitWidthPressed: zoomSetting === "width",
    fitPagePressed: zoomSetting === "page",
    layoutPressed: pdf.isContinuous(),
    fullscreenAvailable: fullscreenAvailable(),
    fullscreen,
    flowing,
  });
}

function clamp(value: unknown, min: number, max: number): number {
  return Math.min(max, Math.max(min, value as number));
}

function isErrorLike(value: unknown): value is { name?: unknown; message?: unknown } {
  return typeof value === "object" && value !== null;
}

function u16be(bytes: Uint8Array, offset: number) {
  return (((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)) >>> 0;
}

function u32be(bytes: Uint8Array, offset: number) {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return "";
  let text = "";
  for (let index = offset; index < offset + length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

function hasDocument() {
  return Boolean(pdf.document() || currentDocument);
}

function isPageMode() {
  return Boolean(pdf.document()) || mode === "fixed" || mode === "comic";
}

function onMessage(event: MessageEvent) {
  protocol.receive(event.data);
}

async function handleOpen(message: FrameOpenMessage) {
  covers.cancel();
  entry = message.entry || null;
  position = message.position || null;
  readingSpeed = typeof message.speed === "number" ? message.speed : null;
  readingActivity?.report();
  settings = message.settings || settings;
  textOverride = message.textOverride ? textSettingsOf(message.textOverride) : null;
  bookmarks =
    message.bookmarks === null ? null : Array.isArray(message.bookmarks) ? message.bookmarks : [];
  sidePanel = "contents";
  highlights =
    message.highlights === null
      ? null
      : Array.isArray(message.highlights)
        ? message.highlights
        : [];
  selected = null;
  selectionMenu = null;
  highlightEditor = null;
  lookUp = null;
  textScope = textOverride ? "document" : "all";
  importedFonts = Array.isArray(message.fonts) ? message.fonts : [];
  goneFonts.clear();
  fontPicker = false;
  fontImport = "idle";
  ensureFont();
  fileSize = typeof message.size === "number" ? message.size : 0;
  providedLabels = message.labels || null;
  language = typeof message.language === "string" ? message.language : language;
  applyAppearance(message.appearance);
  setLabels();

  const view = message.view === "shelf" ? "shelf" : "document";
  bridge.setView(view);
  applyReadingTheme();
  bridge.setShelf(message.shelf ?? { status: "loading", entries: [] });
  bridge.setShelfLabels(message.shelfLabels ?? null);
  if (message.shelfView) bridge.setShelfView(message.shelfView);
  bridge.setLanguage(language);
  bridge.setShelfNotice(null);
  bridge.setShelfRemoval(null);
  bridge.setMenuDocumentId(null);
  resetDocument();
  chapterStarts = [];
  chaptersToken += 1;
  barsShown = false;
  document.body.dataset.bars = "hidden";
  publishReading();
  if (view === "shelf") {
    if (viewer) viewer.hidden = true;
    if (stage) stage.hidden = true;
    hideMessage();
    bridge.setFocusDocumentId(shelfOpenDocumentId);
    shelfOpenDocumentId = null;
    return;
  }
  if (viewer) viewer.hidden = false;
  if (!entry) {
    showMessage(t("empty"), false);
    return;
  }
  if (message.pdf && message.pdfPort) {
    await pdf.open(message.pdf, message.pdfPort, position);
    positionEngine.begin();
    return;
  }
  if (message.foliate) {
    await openDocument(message.foliate, position, entry.format);
    positionEngine.begin();
    return;
  }
  fail("unsupported", t("errorUnsupported"));
}

function resetDocument() {
  destroyDocument();
  pageIndex = 0;
  currentScale = 1;
  meta.reset();
  contents.reset();
  pageLabels = null;
  mode = "pdf";
  documentFormat = "";
  find.reset();
  bridge.setPageIndicator("");
  bridge.setMessage({ hidden: true, text: "", error: false });
  bridge.setPassword({ visible: false, wrong: false });
  if (stage) stage.hidden = true;
  find.close(false);
  publishSurfaces({ suppressFocus: true });
}

const sanitizer = (globalThis as any).ReaderSanitizer;

const flowEngine = createFlow({
  stage: () => stage,
  viewer: () => viewer,
  document: () => currentDocument,
  foliate: () => foliate,
  format: () => documentFormat,
  settings: () => readingSettings(),
  fontFamily: () => fontFamilyFor(pageFont()),
  saveSettings: (next) => storeSettings(next),
  sanitizer,
  purify: () => purify,
  archive,
  hasDocument,
  flowing: () => mode === "flow",
  destroyed: () => destroyed,
  generation: () => viewGeneration,
  beginGeneration: () => ++viewGeneration,
  pageIndex: () => pageIndex,
  zoom: () => zoomSetting,
  setScale: (scale) => {
    currentScale = scale;
  },
  updateIndicator,
  updateFindStatus: () => find.updateStatus(),
  highlightFlow: () => {
    repaintHighlights();
    find.highlightFlow();
  },
  schedulePosition: () => positionEngine.schedule(),
  showZoom: (percent) => {
    bridge.setZoomLevel(t("zoomLevel", { percent }));
  },
});

function loadFlowSection(index: number, page?: number, anchor?: FlowAnchor | null) {
  return flowEngine.loadFlowSection(index, page, anchor);
}

function applyFlowPage(page: number) {
  flowEngine.applyFlowPage(page);
}

function pageForCharOffset(doc: Document, offset: number) {
  return flowEngine.pageForCharOffset(doc, offset);
}

async function goToFlowSection(index: number, anchor?: unknown) {
  await flowEngine.goToFlowSection(index, (anchor as FlowAnchor | null) ?? null);
}

async function importFoliate(source: string) {
  if (hooks && typeof hooks.importFoliate === "function") return hooks.importFoliate(source);
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    return await import(/* @vite-ignore */ url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function importPurify(source: string) {
  if (hooks && typeof hooks.importPurify === "function") return hooks.importPurify(source);
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    const module = await import(/* @vite-ignore */ url);
    return module.default || module;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function purifyFrom(module: any) {
  return module && module.default ? module.default : module;
}

async function openDocument(
  resources: FrameFoliate,
  saved: ReadingPosition | null,
  format: string
) {
  try {
    foliate = await importFoliate(resources.source);
    purify = purifyFrom(await importPurify(resources.purify));
    documentFormat = format;
    if (format === "epub" || format === "cbz") await archive.open();

    if (format === "epub") {
      currentDocument = new foliate.EPUB(archive.loader());
      await currentDocument.init();
    } else if (format === "cbz") {
      currentDocument = comic.load();
    } else if (format === "fb2") {
      if (fileSize > FB2_MAX_BYTES) throw new DocumentError("too-large", "This file is too large");
      const bytes = await requestBytes(0, fileSize);
      currentDocument = await foliate.makeFB2(
        new Blob([bytes as BlobPart], { type: "application/xml" })
      );
    } else if (format === "mobi" || format === "azw3") {
      await checkMobiDrm();
      const mobi = new foliate.MOBI({ unzlib: foliate.unzlibSync });
      currentDocument = await mobi.open(rangedFile(fileSize, requestBytes));
    } else {
      fail("unsupported", t("errorUnsupported"));
      return;
    }

    if (destroyed || !currentDocument) return;
    contents.show(documentOutline(currentDocument.toc));
    void refreshChapters();
    stage.hidden = false;
    hideMessage();
    bridge.setPassword({ visible: false, wrong: false });
    const fixed = format === "cbz" || currentDocument.rendition?.layout === "pre-paginated";
    if (format === "cbz") {
      mode = "comic";
      pageIndex = saved && saved.kind === "page" ? Math.max(0, Math.floor(saved.page)) : 0;
      zoomSetting =
        saved && typeof (saved as PagePosition).zoom !== "undefined"
          ? (saved as PagePosition).zoom
          : settings.pdfFit;
      pageIndex = clamp(pageIndex, 0, Math.max(0, comic.files().length - 1));
      await comic.render();
    } else if (fixed) {
      mode = "fixed";
      pageIndex = saved && saved.kind === "page" ? Math.max(0, Math.floor(saved.page)) : 0;
      zoomSetting =
        saved && typeof (saved as PagePosition).zoom !== "undefined"
          ? (saved as PagePosition).zoom
          : settings.pdfFit;
      pageIndex = clamp(pageIndex, 0, Math.max(0, currentDocument.sections.length - 1));
      await flowEngine.renderFixedPage();
    } else {
      mode = "flow";
      const start = flowEngine.flowStart(saved);
      await loadFlowSection(start.index, start.page, start.anchor);
    }
    void meta.sendDocument();
  } catch (error) {
    if (!destroyed) failDocument(error);
  }
}

function failDocument(error: unknown) {
  const code = errorCode(error);
  if (code === "drm") {
    fail("encrypted", t("errorDrm"));
    return;
  }
  if (code === "too-large") {
    fail("unsupported", t("errorTooLarge"));
    return;
  }
  fail("corrupt", t("errorDamaged"));
}

async function checkMobiDrm() {
  if (fileSize < 100) throw new DocumentError("corrupt", "This file is too small");
  let head = await requestBytes(0, Math.min(fileSize, 100));
  if (ascii(head, 60, 8) !== "BOOKMOBI") throw new DocumentError("corrupt", "Not a MOBI file");
  const record = u32be(head, 78);
  const flagOffset = record + 12;
  if (flagOffset + 2 > head.length) {
    head = await requestBytes(0, Math.min(fileSize, flagOffset + 2));
  }
  if (u16be(head, flagOffset) !== 0)
    throw new DocumentError("drm", "This Document is protected by DRM");
}

function nowMs(): number {
  if (hooks && typeof hooks.now === "function") return hooks.now();
  return performance.now();
}

function updateIndicator() {
  if (selectionMenu) {
    selectionMenu = null;
    selected = null;
  }
  updateControls();
  publishReading();
  const doc = pdf.document();
  if (doc) {
    const number = pageIndex + 1;
    const count = doc.numPages;
    const label =
      pageLabels && typeof pageLabels[pageIndex] === "string" ? pageLabels[pageIndex] : "";
    bridge.setPageIndicator(
      label !== "" && label !== String(number)
        ? t("pageLabeled", { label, page: number, count })
        : t("pageOf", { page: number, count })
    );
    return;
  }
  const flow = flowEngine.state();
  if (mode === "flow" && flow) {
    bridge.setPageIndicator(
      t("sectionPage", {
        page: flow.pageIndex + 1,
        count: flow.pages,
      })
    );
    return;
  }
  if (currentDocument) {
    bridge.setPageIndicator(
      t("pageOf", {
        page: pageIndex + 1,
        count: currentDocument.sections.length,
      })
    );
  }
}

function onViewerScroll() {
  pdf.handleScroll();
}

let fullscreen = false;

function fullscreenAvailable() {
  return typeof parent !== "undefined";
}

function toggleFullscreen() {
  if (!fullscreenAvailable()) return;
  parent.postMessage({ kind: "frame-fullscreen", on: !fullscreen }, "*");
}

function onHostMessage(event: MessageEvent) {
  if (event.source !== parent) return;
  const data = event.data;
  if (!data || typeof data !== "object" || data.kind !== "frame-fullscreen-state") return;
  fullscreen = data.on === true;
  document.documentElement.dataset.fullscreen = String(fullscreen);
  updateControls();
}

function onWheel(event: WheelEvent) {
  if (chrome.view === "shelf") return;
  if (!hasDocument()) return;
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    if (event.deltaY !== 0) zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
    return;
  }
  if (pdf.isContinuous()) return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewer.clientHeight : 1;
  const delta = event.deltaY * unit;
  if (delta === 0 || Math.abs(delta) < Math.abs(event.deltaX * unit)) return;
  const now = nowMs();
  if (now - lastWheelAt > WHEEL_GESTURE_GAP_MS) {
    wheelCarry = 0;
    wheelTurned = false;
  }
  lastWheelAt = now;
  const forward = delta > 0;
  const canScroll = forward
    ? viewer.scrollTop + viewer.clientHeight < viewer.scrollHeight - 1
    : viewer.scrollTop > 0;
  if (canScroll) {
    wheelCarry = 0;
    return;
  }
  event.preventDefault();
  if (wheelTurned) return;
  if (wheelCarry !== 0 && wheelCarry > 0 !== forward) wheelCarry = 0;
  wheelCarry += delta;
  if (Math.abs(wheelCarry) < WHEEL_PAGE_THRESHOLD) return;
  wheelCarry = 0;
  wheelTurned = true;
  if (forward) nextPage();
  else previousPage({ atEnd: true });
}

function destroyDocument() {
  viewGeneration += 1;
  find.invalidate();
  pdf.clearCache();
  archive.revoke();
  comic.clearCache();
  protocol.abortArchive("Reader closed");
  if (currentDocument && typeof currentDocument.destroy === "function") {
    try {
      currentDocument.destroy();
    } catch {}
  }
  currentDocument = null;
  flowEngine.reset();
  positionEngine.reset();
  comic.reset();
  archive.reset();
  protocol.abortReads("Reader closed");
  pdf.destroy();
  if (stage) {
    stage.textContent = "";
    stage.className = "";
    stage.style.width = "";
    stage.style.height = "";
  }
}

function goToPage(index: number, options: { atEnd?: boolean } = {}) {
  if (pdf.isOpen()) {
    pdf.goToPage(index, options);
    return;
  }
  if (!currentDocument || mode === "flow") return;
  const next = clamp(Math.floor(index), 0, Math.max(0, currentDocument.sections.length - 1));
  if (next === pageIndex) return;
  pageIndex = next;
  updateIndicator();
  positionEngine.schedule();
  if (mode === "comic") void comic.render();
  else void flowEngine.renderFixedPage();
  find.updateStatus();
}

function nextPage() {
  if (pdf.isOpen()) {
    goToPage(pageIndex + 1);
    return;
  }
  if (mode === "flow") {
    flowEngine.nextFlowPage();
    return;
  }
  goToPage(pageIndex + 1);
}

function previousPage(options?: { atEnd?: boolean }) {
  if (pdf.isOpen()) {
    goToPage(pageIndex - 1, options);
    return;
  }
  if (mode === "flow") {
    flowEngine.previousFlowPage();
    return;
  }
  goToPage(pageIndex - 1, options);
}

function setZoom(next: FrameZoom) {
  if (!hasDocument()) return;
  zoomSetting = next;
  positionEngine.schedule();
  if (pdf.isOpen()) {
    void pdf.rebuild();
  } else if (mode === "comic") {
    void comic.render();
  } else if (mode === "fixed") {
    void flowEngine.renderFixedPage();
  }
  updateControls();
}

function zoomBy(factor: number) {
  if (mode === "flow") {
    flowEngine.stepFontSize(factor > 1 ? 10 : -10);
    return;
  }
  if (!hasDocument()) return;
  const baseScale = currentScale > 0 ? currentScale : 1;
  setZoom(clamp(baseScale * factor, 0.5, 4));
}

function showPassword(wrong: boolean) {
  stage.hidden = true;
  hideMessage();
  bridge.setPassword({ visible: true, wrong });
}

function requestPassword(wrong: boolean): Promise<string | undefined> {
  showPassword(wrong);
  return new Promise((resolve) => {
    passwordResolver = resolve;
  });
}

function handleLoadError(error: unknown) {
  const name = isErrorLike(error) && typeof error.name === "string" ? error.name : "";
  const text = isErrorLike(error) && typeof error.message === "string" ? error.message : "";
  if (name === "PasswordException") {
    showPassword(false);
    return;
  }
  if (name === "LoadTimeoutError") {
    fail("timeout", t("errorTimeout"));
    return;
  }
  if (
    name === "InvalidPDFException" ||
    name === "FormatError" ||
    name === "UnexpectedResponseException"
  ) {
    fail("corrupt", t("errorCorrupt"));
    return;
  }
  if (/encrypt/i.test(name) || /encrypt/i.test(text)) {
    fail("encrypted", t("errorEncrypted"));
    return;
  }
  fail("corrupt", t("errorGeneric"));
}

function fail(code: "corrupt" | "encrypted" | "unsupported" | "timeout", message: string) {
  destroyDocument();
  stage.hidden = true;
  bridge.setPassword({ visible: false, wrong: false });
  bridge.setMessage({ hidden: false, text: message, error: true });
  post({ kind: "load-error", code, reason: message });
}

function showMessage(message: string, isError: boolean) {
  stage.hidden = true;
  bridge.setPassword({ visible: false, wrong: false });
  bridge.setMessage({ hidden: false, text: message, error: isError });
}

function onPasswordSubmit(value: string) {
  bridge.setPassword({ visible: false, wrong: false });
  if (passwordResolver) {
    const resolve = passwordResolver;
    passwordResolver = null;
    resolve(value);
    return;
  }
  pdf.retry(value);
}

function runCommand(id: string) {
  if (id === "showStats") {
    if (chrome.view === "shelf") bridge.setShelfTab("stats");
    return;
  }
  if (id === "documentStats") {
    const target = chrome.view === "shelf" ? chrome.menuDocumentId : (entry?.id ?? null);
    if (target !== null) bridge.setDocumentStatsId(target);
    return;
  }
  if (chrome.view === "shelf") {
    if (id === "findInDocument" || id === "searchShelf") {
      bridge.requestShelfSearch();
      return;
    }
    if (id === "showShelfOptions") {
      bridge.requestShelfOptions();
      return;
    }
    if (id === "clearShelfFilters") {
      bridge.actions.shelfViewChange(clearFilters(chrome.shelfView));
      return;
    }
    if (id === "newCollection" || id === "renameCollection" || id === "deleteCollection") {
      bridge.requestShelfCollection(id);
      return;
    }
    if (id === "viewImportReport") {
      if (chrome.importState?.status === "done") bridge.requestImportReport();
      return;
    }
  }
  if (chrome.view === "shelf" && READING_COMMANDS.has(id)) return;
  switch (id) {
    case "nextPage":
      nextPage();
      return;
    case "previousPage":
      previousPage();
      return;
    case "firstPage":
      if (mode === "flow") void goToFlowSection(0);
      else goToPage(0);
      return;
    case "lastPage":
      if (pdf.isOpen()) goToPage(pdf.pageCount() - 1);
      else if (mode === "flow" && currentDocument)
        void goToFlowSection(currentDocument.sections.length - 1);
      else if (currentDocument) goToPage(currentDocument.sections.length - 1);
      return;
    case "findInDocument":
      find.open();
      return;
    case "highlightSelection":
      highlightSelection("yellow");
      return;
    case "noteSelection":
      noteSelection();
      return;
    case "lookUpSelection":
      lookUpSelection();
      return;
    case "toggleContents":
      showSidePanel("contents");
      return;
    case "toggleBookmark":
      toggleBookmark();
      return;
    case "showBookmarks":
      showSidePanel("bookmarks");
      return;
    case "showHighlights":
      showSidePanel("highlights");
      return;
    case "sendHighlightsToNote":
      sendHighlights("note");
      return;
    case "exportHighlights":
      sendHighlights("markdown");
      return;
    case "zoomIn":
      zoomBy(1.1);
      return;
    case "zoomOut":
      zoomBy(1 / 1.1);
      return;
    case "fitWidth":
      setZoom("width");
      return;
    case "fitPage":
      setZoom("page");
      return;
    case "increaseFontSize":
      flowEngine.stepFontSize(10);
      return;
    case "decreaseFontSize":
      flowEngine.stepFontSize(-10);
      return;
    case "toggleContinuousScroll":
      pdf.toggleContinuous();
      return;
    case "toggleReadingBars":
      setBars(!barsShown);
      return;
    case "toggleFullScreen":
      toggleFullscreen();
      return;
    case "previousChapter":
      goToChapter(-1);
      return;
    case "nextChapter":
      goToChapter(1);
      return;
    case "toggleStatusBar":
      toggleStatusBar();
      return;
    case "chooseTapZoneLayout":
      setTapZonePicker(true);
      return;
    case "textSettings":
      setTextSettings(true);
      return;
    case "chooseFont":
      setFontPicker(true);
      return;
    case "customStyle":
      setCustomStyleOpen(true);
      return;
    case "codeView":
      setCodeViewOpen(true);
      return;
    case "importFont":
      if (!hasDocument()) return;
      setFontPicker(true);
      importFont();
      return;
    case "backToShelf":
      leave();
      return;
    case "removeFromShelf":
    case "locateDocument":
      if (chrome.view !== "shelf") return;
      if (shelfSelectedDocumentId === null) {
        post({ kind: "shelf-command", id });
      } else {
        post({ kind: "shelf-command", id, documentId: shelfSelectedDocumentId });
      }
      return;
    default:
      return;
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "f") {
    event.preventDefault();
    runCommand("findInDocument");
    return;
  }
  if (
    (event.ctrlKey || event.metaKey) &&
    event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === "u" &&
    chrome.view === "document"
  ) {
    event.preventDefault();
    runCommand("codeView");
    return;
  }
  if (chrome.view === "shelf") return;
  if (
    (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) &&
    openSelectionMenu(true)
  ) {
    event.preventDefault();
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    if (searchBar && !searchBar.hidden) {
      find.close(true);
      return;
    }
    if (contentsPanel && !contentsPanel.hidden) {
      contents.toggle(false);
      return;
    }
    if (barsShown) {
      setBars(false);
      return;
    }
    if (fullscreen) toggleFullscreen();
    return;
  }
  const target = event.target;
  const modified = event.ctrlKey || event.metaKey || event.altKey;
  if (event.key === "Enter" && !modified && hasDocument() && isOnPage(target)) {
    event.preventDefault();
    setBars(!barsShown);
    return;
  }
  if (target instanceof HTMLElement) {
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
      return;
    }
    if (!modified && hasDocument() && !target.closest('[role="dialog"]')) {
      const key = event.key.toLowerCase();
      if (key === "h" && event.shiftKey) {
        event.preventDefault();
        showSidePanel("highlights");
        return;
      }
      if (key === "b" || key === "t") {
        event.preventDefault();
        if (key === "t") showSidePanel("contents");
        else if (event.shiftKey) showSidePanel("bookmarks");
        else toggleBookmark();
        return;
      }
    }
    if (contentsPanel && contentsPanel.contains(target)) return;
    if (target.closest('[role="dialog"]')) return;
  }
  if (!hasDocument()) return;
  switch (event.key) {
    case "ArrowRight":
    case "ArrowDown":
    case "PageDown":
    case " ":
      event.preventDefault();
      if (event.key === " " && event.shiftKey) previousPage();
      else nextPage();
      return;
    case "ArrowLeft":
    case "ArrowUp":
    case "PageUp":
      event.preventDefault();
      previousPage();
      return;
    case "Home":
      event.preventDefault();
      if (mode === "flow") void goToFlowSection(0);
      else goToPage(0);
      return;
    case "End":
      event.preventDefault();
      if (pdf.isOpen()) goToPage(pdf.pageCount() - 1);
      else if (mode === "flow" && currentDocument)
        void goToFlowSection(currentDocument.sections.length - 1);
      else if (currentDocument) goToPage(currentDocument.sections.length - 1);
      return;
    case "+":
    case "=":
      event.preventDefault();
      zoomBy(1.1);
      return;
    case "-":
    case "_":
      event.preventDefault();
      zoomBy(1 / 1.1);
      return;
    case "f":
    case "F":
      if (modified) return;
      event.preventDefault();
      toggleFullscreen();
      return;
    case "m":
    case "M":
      if (modified) return;
      if (target instanceof Element && target.closest('[role="menu"]')) return;
      event.preventDefault();
      setBars(!barsShown);
      return;
    default:
      return;
  }
}

let pointerStart: { x: number; y: number } | null = null;

function onPointerDown(event: PointerEvent) {
  if (chrome.view === "shelf") return;
  if (event.button !== undefined && event.button !== 0) return;
  pointerStart = { x: event.clientX, y: event.clientY };
  if (selectionMenu) closeSelectionMenu();
}

function onPointerUp(event: PointerEvent) {
  if (chrome.view === "shelf") return;
  if (!pointerStart) return;
  const start = pointerStart;
  pointerStart = null;
  if (!hasDocument()) return;
  if (openSelectionMenu(false)) return;
  const mark = event
    .composedPath()
    .find(
      (node): node is HTMLElement =>
        node instanceof Element && node.matches(".reader-hl, .reader-hl-dot")
    );
  if (mark && Math.abs(event.clientX - start.x) <= 10 && Math.abs(event.clientY - start.y) <= 10) {
    openHighlightEditor(mark.dataset.highlight ?? "");
    return;
  }
  const mouse = event.pointerType === "mouse";
  const layout = toTapZoneLayout(settings.tapZones);
  const deltaX = event.clientX - start.x;
  const deltaY = event.clientY - start.y;
  if (!mouse && Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY)) {
    if (layout === "off") return;
    if (deltaX < 0) nextPage();
    else previousPage();
    return;
  }
  if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) return;
  const rect = viewer.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const action = tapZoneAction(
    mouse ? "off" : layout,
    event.clientX - rect.left,
    event.clientY - rect.top,
    rect.width,
    rect.height
  );
  if (action === "menu") {
    const selection = document.getSelection();
    if (!mouse || !selection || selection.isCollapsed) setBars(!barsShown);
  } else if (action === "back") previousPage();
  else if (action === "forward") nextPage();
}

const HOVER_EDGE = 64;

let barsShown = false;
let tapZonePicker = false;
let volumeKeys = false;
let textSettings = false;
let chapterStarts: ChapterStart[] = [];
let chaptersToken = 0;

function isOnPage(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  if (target === document.body || target === document.documentElement) return true;
  return (
    target.closest("#viewer") !== null && target.closest("button, a, input, textarea") === null
  );
}

function setBars(shown: boolean) {
  if (!hasDocument() && shown) return;
  if (barsShown === shown) return;
  barsShown = shown;
  document.body.dataset.bars = shown ? "shown" : "hidden";
  const active = document.activeElement;
  if (!shown && active instanceof HTMLElement && active.closest(".reading-bar")) active.blur();
  publishReading();
}

function onPointerMove(event: PointerEvent) {
  if (event.pointerType !== "mouse" || chrome.view === "shelf" || !hasDocument()) return;
  if (barsShown || window.innerWidth < WIDE_MIN_WIDTH) return;
  if (event.clientY <= HOVER_EDGE || event.clientY >= window.innerHeight - HOVER_EDGE) {
    setBars(true);
  }
}

function readingPosition() {
  const doc = pdf.document();
  if (doc) {
    const count = doc.numPages;
    return {
      index: pageIndex,
      count,
      fraction: pageIndex / count,
      progress: { kind: "page" as const, page: pageIndex + 1, count },
    };
  }
  const flow = flowEngine.state();
  if (mode === "flow" && flow && currentDocument) {
    const count = currentDocument.sections.length;
    const fraction = flowFraction(flow, count);
    const percent = Math.round(fraction * 100);
    return { index: flow.index, count, fraction, progress: { kind: "percent" as const, percent } };
  }
  const count = mode === "comic" ? comic.files().length : currentDocument?.sections.length;
  if (!count) return null;
  return {
    index: pageIndex,
    count,
    fraction: pageIndex / count,
    progress: { kind: "page" as const, page: pageIndex + 1, count },
  };
}

function publishReading() {
  followCodeView();
  const at = hasDocument() ? readingPosition() : null;
  const index = at ? at.index : -1;
  const current = chapterStarts.filter((start) => start.index <= index).at(-1) ?? null;
  const chapters =
    at && at.count > 0
      ? chapterStarts.map((start) => ({ title: start.title, fraction: start.index / at.count }))
      : [];
  const name = entry ? entry.title : "";
  viewer?.setAttribute(
    "aria-label",
    current ? fill(t("withChapter"), { position: name, chapter: current.title }) : name
  );
  bridge.setReading({
    title: entry ? entry.title : "",
    author: entry ? entry.author : "",
    chapters,
    chapter: current ? current.title : null,
    progress: at ? at.progress : null,
    timeLeft: at && at.count > 0 ? timeLeft(readingSpeed, at.fraction, chapters) : null,
    statusBar: settings.statusBar !== false,
    tapZones: toTapZoneLayout(settings.tapZones),
    tapZonePicker: tapZonePicker && hasDocument(),
    volumeKeys,
    readingTheme: toReadingTheme(settings.readingTheme),
    eink: appearance.eink,
    textSettings: textSettings && hasDocument(),
    reflowable: mode === "flow",
    textScope,
    text: textSettingsOf(scopeSettings()),
    fontPicker: fontPicker && textSettings && hasDocument(),
    customStyle: customStyleOpen && hasDocument(),
    codeView: codeViewOpen && hasDocument(),
    codeViewState: codeViewFollower.state(),
    customStyleReport:
      (customStyleOpen || textSettings) && sanitizer
        ? sanitizer.customStyle(textSettingsOf(scopeSettings()).customStyle)
        : { css: "", rules: 0, removed: [] },
    fonts: importedFonts,
    fontImport,
    fontFallback: fontFallback(),
    publisherFont: fontPicker ? publisherFontName() : null,
    bars: barsShown && hasDocument(),
    bookmarks,
    bookmarkHere: bookmarkHere(),
    highlightGroups: highlights === null ? null : groupHighlights(highlights, chapterOf),
    sidePanel,
    selectionMenu,
    highlightEditor,
    lookUp,
    previousChapter: chapterStarts.some((start) => start.index < index),
    nextChapter: at !== null && chapterStarts.some((start) => start.index > index),
  });
}

async function refreshChapters() {
  const token = ++chaptersToken;
  const starts = await contents.chapters();
  if (token !== chaptersToken) return;
  chapterStarts = starts;
  publishReading();
}

function goToChapter(direction: -1 | 1) {
  const at = readingPosition();
  if (!at) return;
  const target =
    direction < 0
      ? chapterStarts.filter((start) => start.index < at.index).at(-1)
      : chapterStarts.find((start) => start.index > at.index);
  if (!target) return;
  if (mode === "flow" && !pdf.isOpen()) void goToFlowSection(target.index);
  else goToPage(target.index);
}

async function seek(value: number) {
  const at = readingPosition();
  if (!at) return;
  if (at.progress.kind === "page") {
    goToPage(clamp(Math.round(value) - 1, 0, at.count - 1));
    return;
  }
  const exact = (clamp(value, 0, 100) / 100) * at.count;
  const index = clamp(Math.floor(exact), 0, at.count - 1);
  await goToFlowSection(index);
  const flow = flowEngine.state();
  if (flow && flow.pages > 1) {
    flowEngine.applyFlowPage(clamp(Math.floor((exact - index) * flow.pages), 0, flow.pages - 1));
  }
}

function toggleStatusBar() {
  settings = { ...settings, statusBar: settings.statusBar === false };
  post({ kind: "settings", settings });
  publishReading();
  onResize();
}

function setTapZonePicker(open: boolean) {
  if (open && !hasDocument()) return;
  tapZonePicker = open;
  if (open) setBars(false);
  publishReading();
}

function setTapZones(layout: TapZoneLayout) {
  settings = { ...settings, tapZones: layout };
  post({ kind: "settings", settings });
  publishReading();
}

function setTextSettings(open: boolean) {
  if (open && !hasDocument()) return;
  textSettings = open;
  if (!open) fontPicker = false;
  publishReading();
}

function setFontPicker(open: boolean) {
  if (open && !hasDocument()) return;
  if (open) textSettings = true;
  fontPicker = open;
  publishReading();
}

function importFont() {
  fontImport = "running";
  post({ kind: "font-import" });
  publishReading();
}

function pageFont(): string {
  const font = readingSettings().font ?? "publisher";
  const id = userFontId(font);
  if (id === null) return font;
  return loadedFonts.has(id) && importedFonts.some((item) => item.id === id) ? font : "publisher";
}

function fontFallback(): boolean {
  const id = userFontId(readingSettings().font ?? "publisher");
  return id !== null && (goneFonts.has(id) || !importedFonts.some((item) => item.id === id));
}

function ensureFont() {
  const id = userFontId(readingSettings().font ?? "publisher");
  if (id === null || loadedFonts.has(id) || goneFonts.has(id) || readingFonts.has(id)) return;
  if (!importedFonts.some((item) => item.id === id)) return;
  readingFonts.add(id);
  void protocol.readFont(id).then(async (buffer) => {
    const ok = buffer !== null && (await registerUserFont(id, buffer));
    readingFonts.delete(id);
    (ok ? loadedFonts : goneFonts).add(id);
    if (ok) relayoutText();
    publishReading();
  });
}

function publisherFontName(): string | null {
  const content = mode === "flow" ? flowEngine.state()?.content : null;
  if (!content || pageFont() !== "publisher") return null;
  const paragraph = content.querySelector("p") ?? content;
  const first = getComputedStyle(paragraph).fontFamily.split(",")[0] ?? "";
  const family = first.trim().replace(/^["']|["']$/g, "");
  const generic = ["serif", "sans-serif", "monospace", "system-ui", "cursive", "fantasy"];
  if (!family || generic.includes(family.toLowerCase())) return null;
  const root = content.getRootNode();
  const css = Array.from((root as ParentNode).querySelectorAll?.("style") ?? [])
    .map((style) => style.textContent ?? "")
    .join("\n");
  return css.includes(family) || paragraph.getAttribute("style")?.includes(family) ? family : null;
}

function setReadingTheme(theme: ReadingTheme) {
  settings = { ...settings, readingTheme: theme };
  post({ kind: "settings", settings });
  applyReadingTheme();
  publishReading();
}

function readingSettings(): ReaderSettings {
  return textOverride ? { ...settings, ...textOverride } : settings;
}

function storeSettings(next: ReaderSettings) {
  if (textOverride && entry) {
    textOverride = textSettingsOf(next);
    settings = { ...next, ...textSettingsOf(settings) };
    post({ kind: "text-override", documentId: entry.id, override: textOverride });
  } else settings = next;
  post({ kind: "settings", settings });
  publishReading();
}

function relayoutText() {
  const state = flowEngine.state();
  if (mode === "flow" && state)
    void flowEngine.repaginateFlow(flowEngine.flowCfi(), state.index, state.pageIndex);
}

function setTextSetting(patch: Partial<TextSettings>) {
  textSettingFor(patch);
  ensureFont();
}

function textSettingFor(patch: Partial<TextSettings>) {
  if (textScope === "document" && entry) {
    textOverride = { ...textSettingsOf(readingSettings()), ...patch };
    post({ kind: "text-override", documentId: entry.id, override: textOverride });
  } else {
    settings = { ...settings, ...patch };
    post({ kind: "settings", settings });
  }
  relayoutText();
  publishReading();
}

function setTextScope(scope: TextScope) {
  flushCustomStyle();
  if (scope === "document" && !textOverride && entry) {
    textOverride = textSettingsOf(settings);
    post({ kind: "text-override", documentId: entry.id, override: textOverride });
  }
  textScope = scope;
  customStyleOpened = textSettingsOf(scopeSettings()).customStyle;
  publishReading();
}

let highlights: Highlight[] | null = [];
let selected: Stretch | null = null;
let selectionMenu: SelectionMenuState | null = null;
let highlightEditor: HighlightEditorState | null = null;
let lookUp: LookUpState | null = null;
let lookUpGeneration = 0;

interface Stretch {
  section: number;
  start: number;
  end: number;
  text: string;
  raw: string;
  rect: { top: number; bottom: number; left: number; right: number };
}

type ComposedRanges = (...args: unknown[]) => StaticRange[];

function selectionInPage(): Range | null {
  if (pdf.isOpen()) return pdfSelection();
  const flow = flowEngine.state();
  if (!flow || mode !== "flow") return null;
  if (hooks && typeof hooks.selectionRange === "function") return hooks.selectionRange();
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  let found: AbstractRange | null = null;
  const composed = (selection as Selection & { getComposedRanges?: ComposedRanges })
    .getComposedRanges;
  if (typeof composed === "function") {
    try {
      found = composed.call(selection, { shadowRoots: [flow.shadow] })[0] ?? null;
    } catch {
      try {
        found = composed.call(selection, flow.shadow)[0] ?? null;
      } catch {
        found = null;
      }
    }
  }
  if (!found || !flow.content.contains(found.startContainer)) {
    const inner = (
      flow.shadow as ShadowRoot & { getSelection?: () => Selection | null }
    ).getSelection?.();
    found = inner && inner.rangeCount > 0 ? inner.getRangeAt(0) : selection.getRangeAt(0);
  }
  if (!found || found.collapsed) return null;
  const range = document.createRange();
  try {
    range.setStart(found.startContainer, found.startOffset);
    range.setEnd(found.endContainer, found.endOffset);
  } catch {
    return null;
  }
  return range;
}

function currentFindRange(): Range | null {
  const flow = flowEngine.state();
  const hit = pdf.isOpen()
    ? document.querySelector(".pdf-page:not([hidden]) .textLayer .reader-search-hit.is-current")
    : flow && mode === "flow"
      ? flow.shadow.querySelector(".reader-search-hit.is-current")
      : null;
  if (!hit || (!pdf.isOpen() && !flow?.content.contains(hit))) return null;
  const range = document.createRange();
  range.selectNodeContents(hit);
  return range;
}

function readSelection(): Stretch | null {
  const inFind = searchBar !== null && searchBar.contains(document.activeElement);
  const ranges = inFind
    ? [currentFindRange(), selectionInPage()]
    : [selectionInPage(), currentFindRange()];
  for (const range of ranges) {
    const stretch = range ? stretchOf(range) : null;
    if (stretch) return stretch;
  }
  return null;
}

function pdfPageOf(node: Node): { index: number; layer: HTMLElement } | null {
  const element = node instanceof Element ? node : node.parentElement;
  const layer = element?.closest<HTMLElement>(".textLayer");
  const slot = layer?.closest<HTMLElement>(".pdf-page");
  if (!layer || !slot) return null;
  return { index: Number(slot.dataset.page), layer };
}

function pdfSelection(): Range | null {
  const range =
    hooks && typeof hooks.selectionRange === "function"
      ? hooks.selectionRange()
      : (() => {
          const selection = document.getSelection();
          return selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
        })();
  if (!range || range.collapsed) return null;
  const page = pdfPageOf(range.startContainer);
  return page && page.layer.contains(range.endContainer) ? range : null;
}

function stretchOf(range: Range): Stretch | null {
  const flow = flowEngine.state();
  const page = pdf.isOpen() ? pdfPageOf(range.startContainer) : null;
  const root = page ? page.layer : flow && mode === "flow" ? flow.content : null;
  if (!root) return null;
  const at = offsetsOf(root, range);
  const raw = range.toString();
  const text = raw.replace(/\s+/g, " ").trim();
  if (!at || text === "") return null;
  const box = range.getBoundingClientRect();
  return {
    section: page ? page.index : (flow?.index ?? 0),
    ...at,
    text,
    raw,
    rect: { top: box.top, bottom: box.bottom, left: box.left, right: box.right },
  };
}

function menuCeiling(): number {
  let ceiling = 8;
  for (const bar of [searchBar, document.querySelector(".reading-bar--top")]) {
    if (!(bar instanceof HTMLElement) || bar.hidden || bar.dataset.shown === "false") continue;
    const box = bar.getBoundingClientRect();
    if (box.height > 0) ceiling = Math.max(ceiling, box.bottom + 8);
  }
  return ceiling;
}

function openSelectionMenu(keyboard: boolean): boolean {
  if (!hasDocument() || highlightEditor) return false;
  const stretch = readSelection();
  if (!stretch) return false;
  selected = stretch;
  selectionMenu = { ...stretch.rect, keyboard, ceiling: menuCeiling() };
  publishReading();
  return true;
}

function closeSelectionMenu() {
  selectionMenu = null;
  selected = null;
  publishReading();
}

function takeSelection(): Stretch | null {
  const stretch = selected ?? readSelection();
  selected = null;
  selectionMenu = null;
  document.getSelection()?.removeAllRanges();
  publishReading();
  return stretch;
}

function repaintHighlights() {
  if (pdf.isOpen()) {
    for (const [index, rendered] of pdf.pages()) paintPdfHighlights(rendered.textLayer, index);
    return;
  }
  const flow = flowEngine.state();
  if (!flow || mode !== "flow") return;
  paintHighlights(flow.content, highlights ?? [], flow.index, appearance.eink);
}

function paintPdfHighlights(layer: HTMLElement, index: number) {
  paintHighlights(layer, highlights ?? [], index, appearance.eink);
}

function storeHighlights(next: Highlight[]) {
  highlights = next.sort((a, b) => a.section - b.section || a.start - b.start);
  if (entry) post({ kind: "highlights", documentId: entry.id, highlights });
  repaintHighlights();
  publishReading();
}

function newHighlight(stretch: Stretch, color: HighlightColor): Highlight {
  const createdAt = Date.now();
  return {
    id: `${createdAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    section: stretch.section,
    start: stretch.start,
    end: stretch.end,
    color,
    note: "",
    text: stretch.text.slice(0, 2000),
    where: bookmarkWhere(),
    createdAt,
  };
}

function highlightSelection(color: HighlightColor) {
  const stretch = takeSelection();
  if (!stretch || highlights === null) return;
  const existing = highlightAt(highlights, stretch.section, stretch.start, stretch.end);
  storeHighlights(
    existing
      ? highlights.map((highlight) => (highlight === existing ? { ...existing, color } : highlight))
      : [...highlights, newHighlight(stretch, color)]
  );
}

function noteSelection() {
  const stretch = takeSelection();
  if (!stretch || highlights === null) return;
  const existing = highlightAt(highlights, stretch.section, stretch.start, stretch.end);
  highlightEditor = existing
    ? { highlight: existing, draft: false }
    : { highlight: newHighlight(stretch, "yellow"), draft: true };
  publishReading();
}

async function documentLanguage(): Promise<unknown> {
  const pdfDocument = pdf.document();
  if (pdfDocument) {
    try {
      const metadata = (await pdfDocument.getMetadata()) as {
        info?: { Language?: unknown };
      } | null;
      return metadata?.info?.Language;
    } catch {
      return undefined;
    }
  }
  return currentDocument?.metadata?.language;
}

async function lookUpSelection() {
  const stretch = takeSelection();
  if (!stretch) return;
  const word = stretch.text.trim().slice(0, 200);
  if (word === "") return;
  const generation = ++lookUpGeneration;
  const { language: tag, source } = lookUpLanguage(await documentLanguage(), language);
  if (generation !== lookUpGeneration) return;
  lookUp = { word, language: tag, source, status: "loading", definition: null, ...stretch.rect };
  publishReading();
  const definition = await protocol.lookUp(word, tag);
  if (generation !== lookUpGeneration || !lookUp) return;
  const clean = definition === null ? "" : cleanDefinition(definition, purify).trim();
  lookUp = { ...lookUp, status: clean === "" ? "missing" : "found", definition: clean || null };
  publishReading();
}

function openHighlightEditor(id: string) {
  const highlight = highlights?.find((candidate) => candidate.id === id);
  if (!highlight) return;
  highlightEditor = { highlight, draft: false };
  publishReading();
}

function saveHighlight(color: HighlightColor, note: string) {
  const editing = highlightEditor;
  highlightEditor = null;
  if (!editing || highlights === null) return publishReading();
  const saved = { ...editing.highlight, color, note: note.trim() === "" ? "" : note };
  storeHighlights(
    editing.draft
      ? [...highlights, saved]
      : highlights.map((highlight) => (highlight.id === saved.id ? saved : highlight))
  );
}

function chapterOf(section: number): string {
  return chapterStarts.filter((start) => start.index <= section).at(-1)?.title ?? "";
}

function openHighlight(id: string) {
  const highlight = highlights?.find((candidate) => candidate.id === id);
  if (!highlight || !hasDocument()) return;
  if (pdf.isOpen()) {
    goToPage(highlight.section);
  } else if (mode === "flow") {
    void loadFlowSection(highlight.section, undefined, (doc) =>
      rangeAt(doc.body, highlight.start)
    ).then(() => {
      positionEngine.schedule();
      publishReading();
    });
  } else {
    goToPage(highlight.section);
  }
  if (window.innerWidth < 600) contents.toggle(false);
  openHighlightEditor(id);
}

function sendHighlights(target: "note" | "markdown") {
  if (!entry || !highlights || highlights.length === 0) return;
  const groups = groupHighlights(highlights, chapterOf);
  post({
    kind: "highlights-export",
    documentId: entry.id,
    target,
    title: entry.title,
    markdown: highlightsMarkdown(entry.title, entry.author, groups),
    html: highlightsHtml(entry.title, entry.author, groups),
  });
}

function deleteHighlight() {
  const editing = highlightEditor;
  highlightEditor = null;
  if (!editing || editing.draft || highlights === null) return publishReading();
  storeHighlights(highlights.filter((highlight) => highlight.id !== editing.highlight.id));
}

function onKeyUp(event: KeyboardEvent) {
  if (event.key !== "Shift" || selectionMenu || chrome.view !== "document") return;
  const target = event.target as HTMLElement | null;
  if (target?.closest?.("input, textarea, [role='dialog'], [role='toolbar']")) return;
  openSelectionMenu(true);
}

function onContextMenu(event: Event) {
  if (openSelectionMenu(false)) event.preventDefault();
}

let bookmarks: Bookmark[] | null = [];
let sidePanel: SidePanelTab = "contents";
let sidePanelFocusToken = 0;
let landedSidePanelFocusToken = 0;

function bookmarkHere(): string | null {
  if (!hasDocument() || bookmarks === null) return null;
  const here = positionEngine.message().position;
  return bookmarks.find((bookmark) => samePlace(bookmark.position, here))?.id ?? null;
}

function bookmarkWhere(): string {
  const at = readingPosition();
  const index = at ? at.index : -1;
  const chapter = chapterStarts.filter((start) => start.index <= index).at(-1)?.title ?? "";
  const progress = at?.progress;
  const spot = !progress
    ? ""
    : progress.kind === "page"
      ? fill(t("bookmarkPage"), { page: progress.page })
      : fill(t("bookmarkPercent"), { percent: progress.percent });
  return [chapter, spot].filter((part) => part !== "").join(" · ");
}

function bookmarkText(): string {
  if (mode !== "flow") return "";
  const range = flowEngine.rangeForFlowPage();
  if (!range) return "";
  const body = range.startContainer.ownerDocument?.body;
  if (!body) return "";
  const rest = range.cloneRange();
  rest.setEnd(body, body.childNodes.length);
  return rest.toString().replace(/\s+/g, " ").trim().slice(0, 200);
}

function storeBookmarks(next: Bookmark[]) {
  bookmarks = next;
  if (entry) post({ kind: "bookmarks", documentId: entry.id, bookmarks: next });
  publishReading();
}

function toggleBookmark() {
  if (!hasDocument() || bookmarks === null) return;
  const here = bookmarkHere();
  if (here !== null) {
    storeBookmarks(bookmarks.filter((bookmark) => bookmark.id !== here));
    return;
  }
  const createdAt = Date.now();
  const bookmark: Bookmark = {
    id: `${createdAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    position: positionEngine.message().position,
    createdAt,
    where: bookmarkWhere(),
    text: bookmarkText(),
  };
  storeBookmarks([bookmark, ...bookmarks]);
}

function removeBookmark(id: string) {
  if (bookmarks === null) return;
  storeBookmarks(bookmarks.filter((bookmark) => bookmark.id !== id));
}

function jumpToBookmark(id: string) {
  const bookmark = bookmarks?.find((candidate) => candidate.id === id);
  if (!bookmark || !hasDocument()) return;
  const target = bookmark.position;
  if (target.kind === "page") {
    goToPage(target.page);
  } else if (mode === "flow") {
    const start = flowEngine.flowStart(target);
    void loadFlowSection(start.index, start.page, start.anchor).then(() => {
      positionEngine.schedule();
      publishReading();
    });
  }
  publishReading();
  if (window.innerWidth < 600) contents.toggle(false);
}

function showSidePanel(tab: SidePanelTab) {
  const open = Boolean(contentsPanel && !contentsPanel.hidden);
  if (open && sidePanel === tab) {
    cancelSidePanelFocus();
    contents.toggle(false);
    return;
  }
  sidePanel = tab;
  const request: SidePanelFocusRequest = { tab, token: ++sidePanelFocusToken };
  publishReading();
  publishChrome({ ...chrome, sidePanelFocusRequest: request });
  if (!open) contents.toggle(true);
}

function landSidePanelFocus(tab: SidePanelTab) {
  const tabButton = el(`side-tab-${tab}`) as HTMLElement | null;
  const first =
    tab === "contents"
      ? contentsTree?.querySelector<HTMLElement>('[role="treeitem"]')
      : tab === "bookmarks"
        ? contentsPanel?.querySelector<HTMLElement>(".bookmark__jump")
        : contentsPanel?.querySelector<HTMLElement>(".highlights__jump");
  (first ?? tabButton)?.focus();
}

function cancelSidePanelFocus() {
  if (chrome.sidePanelFocusRequest) {
    publishChrome({ ...chrome, sidePanelFocusRequest: null });
  }
}

let codeViewOpen = false;
const codeViewFollower = createCodeViewFollower();

function setCodeViewOpen(open: boolean) {
  if (open && (!hasDocument() || mode !== "flow")) return;
  if (!open) {
    closeCodeView();
    publishReading();
    return;
  }
  textSettings = false;
  fontPicker = false;
  if (customStyleOpen) {
    flushCustomStyle();
    customStyleOpen = false;
  }
  codeViewOpen = true;
  publishReading();
}

function closeCodeView() {
  codeViewOpen = false;
  codeViewFollower.reset();
}

function followCodeView() {
  const state = flowEngine.state();
  if (!codeViewOpen || !state) return;
  codeViewFollower.follow(state, () => flowEngine.codeSource(), publishReading);
}

let customStyleOpen = false;
let customStyleOpened = "";
let customStyleTimer: ReturnType<typeof setTimeout> | undefined;
let customStylePending = false;
const CUSTOM_STYLE_PAUSE_MS = 300;

function scopeSettings(): ReaderSettings {
  return textScope === "document" ? readingSettings() : settings;
}

function setCustomStyleOpen(open: boolean) {
  if (open && (!hasDocument() || mode !== "flow")) return;
  if (open) {
    textSettings = false;
    fontPicker = false;
    closeCodeView();
    customStyleOpened = textSettingsOf(scopeSettings()).customStyle;
  } else flushCustomStyle();
  customStyleOpen = open;
  publishReading();
}

function setCustomStyle(css: string) {
  if (textScope === "document" && entry) {
    textOverride = { ...textSettingsOf(readingSettings()), customStyle: css };
  } else settings = { ...settings, customStyle: css };
  customStylePending = true;
  clearTimeout(customStyleTimer);
  customStyleTimer = setTimeout(flushCustomStyle, CUSTOM_STYLE_PAUSE_MS);
  publishReading();
}

function flushCustomStyle() {
  clearTimeout(customStyleTimer);
  if (!customStylePending) return;
  customStylePending = false;
  if (textScope === "document" && entry && textOverride) {
    post({ kind: "text-override", documentId: entry.id, override: textOverride });
  } else post({ kind: "settings", settings });
  relayoutText();
}

function resetTextOverride() {
  if (!textOverride || !entry) return;
  textOverride = null;
  textScope = "all";
  post({ kind: "text-override", documentId: entry.id, override: null });
  ensureFont();
  relayoutText();
  publishReading();
}

function leave() {
  if (destroyed) return;
  setBars(false);
  tapZonePicker = false;
  textSettings = false;
  fontPicker = false;
  flushCustomStyle();
  customStyleOpen = false;
  closeCodeView();
  positionEngine.flush();
  destroyDocument();
  post({ kind: "back" });
}

function onPageHide() {
  positionEngine.flush();
  destroyDocument();
  post({ kind: "closed" });
}

function onResize() {
  if (!hasDocument()) return;
  if (typeof zoomSetting === "number" && pdf.isOpen()) return;
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (pdf.isOpen()) {
      void pdf.rebuild();
    } else if (mode === "flow") {
      const state = flowEngine.state();
      if (state) void flowEngine.repaginateFlow(flowEngine.flowCfi(), state.index, state.pageIndex);
    } else if (mode === "comic") {
      void comic.render();
    } else if (mode === "fixed") {
      void flowEngine.renderFixedPage();
    }
  }, 150);
}

function cleanup() {
  readingActivity?.dispose();
  covers.cancel();
  destroyed = true;
  protocol.close();
  positionEngine.stop();
  surfacesObserver?.disconnect();
  clearTimeout(resizeTimer);
  cancelSidePanelFocus();
  document.removeEventListener("keydown", onKeyDown);
  document.removeEventListener("keyup", onKeyUp);
  viewer.removeEventListener("contextmenu", onContextMenu);
  window.removeEventListener("pagehide", onPageHide);
  window.removeEventListener("resize", onResize);
  viewer.removeEventListener("pointerdown", onPointerDown);
  viewer.removeEventListener("pointerup", onPointerUp);
  document.removeEventListener("pointermove", onPointerMove);
  viewer.removeEventListener("wheel", onWheel);
  viewer.removeEventListener("scroll", onViewerScroll);
  window.removeEventListener("message", onHostMessage);
  destroyDocument();
  if (mountedRoot) unmountApp(mountedRoot);
}

setLabels();

document.addEventListener("keydown", onKeyDown);
document.addEventListener("keyup", onKeyUp);
viewer.addEventListener("contextmenu", onContextMenu);
window.addEventListener("pagehide", onPageHide);
window.addEventListener("resize", onResize);
viewer.addEventListener("pointerdown", onPointerDown);
viewer.addEventListener("pointerup", onPointerUp);
document.addEventListener("pointermove", onPointerMove);
viewer.addEventListener("wheel", onWheel, { passive: false });
viewer.addEventListener("scroll", onViewerScroll, { passive: true });
window.addEventListener("message", onHostMessage);
updateControls();

let mountedRoot: HTMLElement | null = null;

function startApp(root: HTMLElement) {
  mountedRoot = root;
  mountApp(root, appearance, subscribeAppearance, bridge);
  adoptSurfaces();
  find.bind();
}

const appRoot = el("app-root");
if (appRoot) {
  startApp(appRoot);
} else {
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const root = el("app-root");
      if (root) startApp(root);
    },
    { once: true }
  );
}

protocol.onOpen = handleOpen;
protocol.onCommand = runCommand;
protocol.onLanguage = (nextLanguage, labels, shelfLabels) => {
  language = nextLanguage;
  bridge.setLanguage(nextLanguage);
  if (labels) providedLabels = labels;
  if (shelfLabels) bridge.setShelfLabels(shelfLabels);
  setLabels();
};
protocol.onAppearance = applyAppearance;
protocol.onVolumeKeys = (delivered) => {
  volumeKeys = delivered;
  if (hasDocument()) publishReading();
};
protocol.onShelf = (state) => {
  bridge.setShelf(state);
  bridge.setShelfRemoval(null);
  const focus = chrome.focusDocumentId;
  if (focus !== null && !state.entries.some((row) => row.id === focus)) {
    bridge.setFocusDocumentId(null);
  }
  if (
    shelfSelectedDocumentId !== null &&
    !state.entries.some((row) => row.id === shelfSelectedDocumentId)
  ) {
    shelfSelectedDocumentId = null;
  }
};
protocol.onRemoveCounts = (message) => {
  bridge.setShelfRemoval({
    documentId: message.documentId,
    title: message.title,
    body: message.body,
    stats: message.stats,
  });
};
protocol.onFonts = (message) => {
  importedFonts = message.fonts;
  fontImport = message.error ? "error" : "idle";
  if (message.imported && hasDocument()) setTextSetting({ font: `user:${message.imported}` });
  else {
    relayoutText();
    publishReading();
  }
};

protocol.onReadingSpeed = (documentId, speed) => {
  if (entry === null || entry.id !== documentId) return;
  readingSpeed = speed;
  publishReading();
};
protocol.onReadingStats = (stats) => {
  publishChrome({ ...chrome, readingStats: stats });
};
protocol.onCoverJob = (job) => {
  void covers.run(job);
};
protocol.onImport = (state) => {
  bridge.setImportState(state);
};
protocol.onShelfResult = (message) => {
  bridge.setShelfNotice(message === null ? null : { text: message, error: true });
};

if (port) {
  port.onmessage = onMessage;
  port.start();
  port.postMessage({ kind: "ready" });
}
if (hooks && typeof hooks.onReady === "function") hooks.onReady(cleanup);
if (hooks && typeof hooks.onPreactOptions === "function") hooks.onPreactOptions(options);
