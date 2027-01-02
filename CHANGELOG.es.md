# Registro de cambios

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
y este proyecto sigue el [Versionado Semántico](https://semver.org/spec/v2.0.0.html).

## [0.35.1] - 2027-01-02

### Added
- API de Plugin: Un Plugin ahora puede declarar herramientas que otros Plugins pueden listar, describir y llamar

### Changed
- El texto blanco en los botones primarios y destructivos ahora sigue siendo legible en temas claros y oscuros
- El color de acento predeterminado es un azul más profundo, y un antiguo valor predeterminado guardado se actualiza a este una vez
- Los enlaces, iconos y el logotipo ahora usan sus propios colores de acento para que se lean con claridad
- El estado del libro y el formato de exportación ahora muestran claramente qué opción está seleccionada
- Plugin MCP Server: Tres herramientas reemplazan a dieciocho y pueden listar, describir y llamar a cualquier herramienta, incluidas las herramientas de otros Plugins

### Fixed
- Los espacios al final de un párrafo se conservan después de recargar
- Retroceso ya no provoca un error justo antes de un salto de escena
- Crear una nota desde la página de notas vacía ahora funciona
- Restaurar una copia de seguridad ahora conserva el texto que contiene un carácter nulo

## [0.35.0] - 2026-12-31

### Added
- Las Galerías incorporan los diseños Lista y Tarjetas pequeñas, con zoom mediante teclado, rueda y pellizco, y una misma ordenación para todas las galerías
- Cada Lista de Galería ahora incluye un menú de encabezado y columnas que se pueden redimensionar
- La Lista de Libros muestra Estado del Libro, recuento de palabras y fechas; la Lista de Notas muestra vista previa, Libro, Etiquetas y fechas
- Las Listas de Lienzos y Presentaciones incluyen acciones para cada entrada

### Changed
- Las tarjetas de modelos de dictado ya no muestran la indicación de velocidad y memoria ni la línea de Idiomas

### Fixed
- Los elementos sin Libro ahora siguen la dirección de ordenación elegida en la Lista de Libros
- El control Estado del Libro se muestra completo en la Lista de Libros y permanece completo en la ventana predeterminada
- La barra de herramientas de Libros permanece en una sola fila
- Los nombres largos de Libro y las Etiquetas permanecen dentro de sus celdas de Lista, y los nombres cortos de Libro permanecen completos
- Las Etiquetas que no caben muestran un recuento +N en lugar de cortarse
- El zoom ya no cambia la página en una Galería vacía ni dentro de menús abiertos
- El espacio alrededor del anillo del Libro en Presentaciones ahora coincide con el tema
- Redimensionar las columnas mantiene el foco en el título del Libro en la Lista de Libros

## [0.34.0] - 2026-12-30

### Added
- El Dictado ahora funciona en Windows
- Las Presentaciones ahora pueden reproducir video y audio en las Diapositivas
- Hay 28 Efectos nuevos disponibles para Diapositivas, entradas y salidas
- Ahora puedes sincronizar la Nota abierta desde el panel de sincronización
- La sincronización ahora pregunta cómo resolver los conflictos
- Las Presentaciones y sus archivos multimedia ahora se sincronizan entre dispositivos
- La Galería de Canvas ahora se puede ordenar y filtrar, con las Notas fijadas primero

### Changed
- TinyASR es ahora el modelo de Dictado recomendado, con inglés y español, mayúsculas y puntuación en una descarga de 34 MB
- Instalar un modelo de Dictado ya no reemplaza al modelo que ya está en uso
- Las imágenes de las Presentaciones ahora se almacenan con los archivos multimedia y se incluyen en las Copias de seguridad y en la sincronización
- Los documentos de una versión más reciente se abren en solo lectura
- Al exportar una Presentación ahora se muestra cada Diapositiva después de su último clic, o una página por clic

### Fixed
- Detener el Dictado conserva las últimas palabras que dijiste
- El texto escrito mientras una sincronización realiza una copia de seguridad o descarga se conserva
- Guardar una Presentación ya no falla cuando una de sus imágenes no se puede mover
- Los videos de fondo y las imágenes en movimiento ahora explican cuál es el problema y se pueden reproducir
- Los Plugins que abren una Nota ahora muestran el lugar solicitado en lugar de una posición guardada
- Los Plugins pueden insertar contenido justo después de un Capítulo abierto incluso cuando se vuelve a abrir

## [0.33.2] - 2026-12-25

### Added
- Los menús de las diapositivas ahora permiten reordenar las diapositivas arrastrándolas y cambiar el color o el estilo de la diapositiva que se está presentando
- El editor de diapositivas recuerda qué paneles tenías abiertos
- Ahora es más fácil acceder a la Vista del orador durante una presentación

### Fixed
- Un menú de Diapositiva ahora se abre junto a la diapositiva a la que pertenece
- En escritorio, pulsar Escape una vez ahora permite salir de una presentación

## [0.33.0] - 2026-12-25

### Added
- Presentaciones: crear presentaciones de diapositivas con temas, diseños, Animaciones de entrada, notas del orador y deshacer
- Crear y editar diapositivas con un clasificador, transiciones, temas y etiquetas de lista
- Presentar a pantalla completa con Vista del orador o exportar presentaciones a PDF y PNG con cada Animación de entrada mostrada
- Enlazar a una presentación desde notas, capítulos y cuadros de texto, y colocar presentaciones en un lienzo
- Explorar presentaciones en una galería, crear nuevas desde un diálogo y abrirlas desde la barra lateral
- Las presentaciones se incluyen en las copias de seguridad y restauraciones y se desvinculan cuando se elimina un libro

### Fixed
- Se corrigieron varios problemas encontrados durante las pruebas

## [0.32.0] - 2026-12-24

### Added
- Exportar un Canvas desde su tarjeta o encabezado a un archivo, e importarlo desde la Galería para restaurarlo
- Las exportaciones de Canvas esperan a las ediciones pendientes y rechazan un archivo que no se podría volver a importar
- Las tarjetas de Canvas ahora muestran el tamaño de cada Canvas
- Símbolos ahora incluye 19 emojis nuevos, y los emojis guardados se actualizan a la forma más reciente
- Plugin Spreadsheets: crear y editar hojas de cálculo con guardado automático, deshacer y relleno de series
- Plugin Spreadsheets: añadir gráficos de líneas, de barras y de radar, importar y exportar CSV, e insertar tablas y gráficos en un Capítulo
- API de Plugin: Los Plugin ahora pueden ejecutar código WebAssembly, lo que les permite ofrecer herramientas más completas dentro de Maibuk

### Changed
- Buscar y Reemplazar ahora muestra solo la fila de búsqueda hasta que la amplías, y recuerda esa elección
- Las tarjetas de nota ahora apilan sus etiquetas y fecha en filas separadas
- En un Canvas, los elementos seleccionados y sus Conexiones ahora se dibujan por encima de otros elementos, y Ajustar vista deja un margen ligeramente distinto
- El Canvas ahora sigue el tema claro u oscuro del sistema de forma predeterminada
- Un pequeño movimiento del puntero en un Canvas ahora cuenta como un clic en lugar de un desplazamiento
- Buscar ahora clasifica las coincidencias de palabra completa por encima de las coincidencias parciales
- API de Plugin: Los Plugin pueden usar importaciones con comillas invertidas; sus componentes ahora aceptan texto como cadenas y rechazan children, ref, key o HTML sin procesar

### Fixed
- Un Conflicto de sincronización ahora se abre por encima del panel de sincronización y siempre se puede responder
- Exportar a EPUB ya no falla
- Los elementos de tarea en Notas conservan su asa de arrastre, y las casillas de tarea se alinean con su texto
- Abrir una nota temporal en un navegador ya no provoca que la aplicación se cierre inesperadamente
- Libros y mapas ahora bloquean más contenido no seguro al abrirse
- Tabulador ahora se mantiene en la confirmación de eliminación de la tarjeta de un Canvas

### Removed
- Se ha eliminado la compatibilidad con versiones de Safari anteriores a la 16.4
- API de Plugin: Los manifiestos de Plugin ya no aceptan nombres de icono que se eliminaron del conjunto de iconos

## [0.31.1] - 2026-12-20

### Fixed
- Las tablas se adaptan mejor a las pantallas estrechas, con acciones solo de icono, un paginador más compacto y un campo de búsqueda que se reduce

## [0.31.0] - 2026-12-20

### Added
- Nueva vista de tabla para listas con ordenación, filtrado, búsqueda, paginación y selección de filas para acciones en lote
- Las columnas se pueden fijar, redimensionar y reordenar, y las tablas llenan su espacio con botones de página compactos
- Las filas se pueden agrupar con totales o mostrar como un árbol expandible con más elementos cargados a demanda
- Las celdas se pueden editar in situ y toda la tabla se puede exportar a un archivo CSV
- Las tablas funcionan completamente desde el teclado: escribir para saltar a una fila, teclas de flecha, redimensionar y menús de columnas
- Nueva sección Diagnósticos en Ajustes con un registro de diagnóstico y un informe de problema que puedes compartir con soporte
- Plugin MCP Server: las nuevas herramientas `create_canvas`, `rename_canvas` y `delete_canvas` permiten a los asistentes gestionar Lienzos
- API de Plugin: los Plugins pueden crear, renombrar y eliminar Lienzos con `library.canvases.create`, `update` y `delete`
- API de Plugin: los Plugins pueden renderizar tablas con `maibuk-data-table`: ordenación, agrupación, filas de árbol, edición in situ y exportación a CSV

### Changed
- Las listas de Copias de seguridad y de actividad de MCP ahora usan la nueva vista de tabla con ordenación y filtrado

### Fixed
- Las opciones de la barra lateral de Ajustes ahora ocupan todo el ancho de su fila
- La página de Ajustes ahora está centrada en pantallas anchas en lugar de quedarse pegada a un lado

## [0.30.1] - 2026-12-18

### Added
- Cuando se selecciona texto, los comandos de Plugin que actúan sobre la selección aparecen en un único menú
- Los Plugins pueden pedir que apruebes una dirección web, y las direcciones aprobadas se muestran en Ajustes
- Plugin MCP Server: las herramientas `read_canvas` y `edit_canvas` permiten a los clientes MCP inspeccionar y actualizar elementos y conexiones de Canvas
- Plugin MCP Server: los resultados de búsqueda de Canvas ahora incluyen suficiente información para localizar el elemento coincidente
- API de Plugin: Los Plugins pueden añadir comandos que se dirijan a sus propios tipos de elemento o a la selección actual, lo que requiere `editor:read`
- API de Plugin: Los Plugins pueden leer elementos y conexiones de Canvas y actualizar elementos individuales mediante `library.canvases`
- API de Plugin: `library.books.create` añade un libro y `library.books.importEpub` importa un EPUB a partir de un permiso de archivo
- API de Plugin: `network.requestHost` permite a los Plugins solicitar un host de red; los hosts aprobados permanecen mientras se mantenga `hosts:request`
- API de Plugin: `network.fetch` añade `responseType` binario y `secretPlaceholders` para secretos guardados en la ruta de la URL, la consulta y el cuerpo
- API de Plugin: Los Plugins pueden mostrar gráficos de barras, de líneas, de áreas, circulares, de anillos y de radar, además de los componentes Stat, Badge, Card y Timeline
- API de Plugin: Los Plugins pueden usar las marcas en línea Strong, Emphasis, Code y Link dentro de Text

### Changed
- La barra lateral oculta ahora se abre desde un fino control en el borde, y al posar el puntero sobre él se abre sin mover el foco

### Fixed
- Las vistas previas de enlaces ya no desaparecen cuando cambia el idioma de la interfaz mientras se carga una de ellas
- Los Plugins con trabajo en curso ya no se detienen tras cinco minutos de inactividad en mitad de una tarea
- API de Plugin: `network.fetch` ahora funciona en Android y escritorio, incluidos los hosts en puertos no predeterminados

## [0.30.0] - 2026-12-16

### Added
- La barra lateral de escritorio ahora tiene los modos Completo, Compacto y Oculto, con una barra estrecha de iconos y un cajón temporal para el modo Oculto
- Los widgets del lienzo ahora se pueden mostrar a pantalla completa dentro de la ventana actual

### Changed
- Uso de recursos en los ajustes de Ventana ahora muestra barras de CPU y memoria y un desglose del almacenamiento por aplicación, datos, copias de seguridad y plugins

## [0.29.4] - 2026-12-15

### Fixed
- La configuración de la habilidad de creación de Plugin ya no elimina una carpeta o archivo real existente allí, y en su lugar advierte
- La configuración de la habilidad de creación de Plugin ahora funciona de forma fiable en Windows

## [0.29.3] - 2026-12-14

### Added
- API de Plugin: `client.activated` se resuelve una vez gestionado el inicio, con o sin un motivo, o cuando el Plugin se detiene primero

### Changed
- Los diseños móviles son más compactos: las páginas de ajustes y de Plugin usan menos relleno, y las barras superiores son más compactas
- Las herramientas de Canvas ahora se sitúan en la parte inferior en pantallas estrechas, y los títulos largos de Canvas muestran puntos suspensivos mientras no tienen el foco
- La ventana de la aplicación ahora se puede estrechar hasta 360 px de ancho y 640 px de alto
- Las exportaciones EPUB ahora eliminan la configuración de fuentes del autor para que los lectores de libros electrónicos puedan aplicar su propia tipografía
- API de Plugin: `navigation.openEntity` ahora se resuelve una vez que el editor de destino está listo, o tras 5 segundos si no aparece ninguno

### Fixed
- La sincronización ahora recupera un elemento eliminado en este dispositivo después de que otro dispositivo eligió Mantener y enviar
- El diálogo de Conflicto de sincronización ahora permanece abierto hasta que eliges una opción, y un conflicto pendiente ya no bloquea las ejecuciones posteriores de sincronización
- Fijar o reordenar un Canvas ya no se trata como un cambio de contenido durante la sincronización
- La revisión y los diálogos de sincronización ahora distinguen entre elementos con el mismo título y elementos sin título, y las instantáneas sin título ya no detienen una recepción
- Guardar un capítulo explícitamente ahora muestra un error si falla, en lugar de no hacer nada en silencio
- La búsqueda de palabras ahora usa la selección ya asentada, por lo que se abre con el texto que seleccionaste
- Abrir la aplicación desde un enlace ahora respeta los enlaces de inicio lentos en lugar de descartarlos tras una espera fija
- La importación y el reinicio ahora se detienen con un error si no se puede crear la copia de seguridad de salvaguarda
- Las imágenes cuyo enlace temporal ha caducado ahora muestran un marcador de posición de imagen no disponible en lugar de una imagen rota
- Las imágenes pegadas ahora informan de fallos de lectura y se capturan de forma fiable incluso cuando llegan lentamente
- Copiar un bloque de código ahora muestra un error si falla la escritura en el portapapeles
- Elegir archivos o carpetas en la aplicación web ahora funciona de forma fiable cuando cambias o cancelas
- Instalar un Plugin web ahora verifica los archivos y se recupera de una actualización interrumpida
- Abrir una biblioteca ahora informa de fallos de configuración o actualización en lugar de continuar en silencio
- Saltar a una nota al pie en otro capítulo ahora se desplaza hasta ella una vez que ese capítulo está listo
- La exportación de imágenes ahora captura desde una copia fuera de pantalla, dejando la página sin cambios mientras se guarda
- Las acciones de selección ahora siguen el texto seleccionado inmediatamente
- Plugin Clock: las alertas de Pomodoro ahora se rearman correctamente para cada fase
- Plugin Maps: ahora aparece una advertencia cuando fallan los recursos del mapa, para que los sellos personalizados, las imágenes y los rellenos no desaparezcan en silencio
- Plugin Reader: la vista Código ahora muestra un mensaje de no disponible cuando no se puede leer la fuente de una sección
- Plugin Reader: los informes de importación ahora separan los fallos de almacenamiento y acceso a archivos de los archivos ilegibles, y ocultan Ver informe cuando hay un fallo
- Plugin Reader: los guardados fallidos y las eliminaciones de documentos ahora muestran errores en lugar de ser silenciosos
- Plugin Reader: las importaciones de carpetas ahora advierten cuando los documentos llegan a la Estantería pero no pueden unirse a su Colección

## [0.29.2] - 2026-12-08

### Added
- El diseño de portada ahora incluye un conjunto completo de herramientas de dibujo: lápiz, pluma, formas, texto, relleno y borrador
- Añade imágenes, rellenos, etiquetas, líneas y formas a las portadas, con controles para cada uno
- Elige una plantilla y un preajuste de tamaño al iniciar o cambiar una portada
- Exporta portadas como PNG, JPEG, PDF o SVG con una resolución seleccionable
- Arrastra capas en una portada y ajústalas a los bordes de la página, a los centros y a otras capas

### Changed
- La pantalla de diseño de portada tiene una nueva disposición con acceso más fácil a herramientas, capas, propiedades, zoom, plantillas, exportación y guardado
- Las portadas creadas por una versión más reciente ahora se abren en solo lectura con un aviso claro
- Al salir del diseño de portada con cambios sin guardar, ahora se pregunta si guardar, descartar o cancelar
- La aplicación de escritorio ahora pregunta antes de salir cuando una portada tiene cambios sin guardar
- Las etiquetas de portada ahora ajustan su texto con más precisión, incluso cuando la fuente elegida no está instalada
- El diseño de portada ahora se adapta a los teléfonos, con la barra superior y el conjunto de herramientas desplazándose horizontalmente
- Los valores predeterminados de las herramientas de portada ahora permiten a los autores editar el grosor del trazo para nuevas líneas y formas

### Fixed
- Al pegar texto limpio, ya no quedan estilos de resaltado sobrantes cuando se elimina un color de resaltado
- Las reglas personalizadas de limpieza al pegar ahora eliminan solo los valores de color exactos que indican
- Las reglas de limpieza al pegar para resaltados ahora coinciden con el estilo original del texto pegado
- El área de escritura ya no falla después de soltar un archivo en ella
- Las imágenes movidas permanecen en su lugar en la portada, y las etiquetas redimensionadas se quedan donde las muestra la vista previa
- Los tiradores de arrastre de la portada, los campos de propiedades y las guías de ajuste son más fiables

## [0.29.1] - 2026-12-06

### Added
- Las etiquetas del lienzo te permiten escribir directamente en el lienzo y dar estilo a la fuente, el tamaño, el color, el grosor y la alineación
- Las etiquetas del lienzo se pueden redimensionar, escalar y girar con manejadores o el teclado; su tarjeta puede restaurar el ancho automático
- Una etiqueta del lienzo de una línea puede curvarse a lo largo de una curva con su campo Curvar o su manejador de curvatura
- Los elementos del lienzo se ajustan a los elementos cercanos con guías de alineación mientras los mueves o cambias de tamaño; mantén pulsado Alt para desactivar el ajuste
- Los controles de apilamiento mueven los elementos del lienzo hacia delante, hacia atrás, al frente o al fondo desde el menú del elemento o los atajos
- Los elementos del lienzo se pueden duplicar desde el menú del elemento o con un atajo; la copia queda seleccionada y desplazada
- Los elementos del lienzo se bloquean y desbloquean desde el menú del elemento; los elementos bloqueados muestran una insignia de bloqueo y no se pueden mover, cambiar de tamaño, eliminar ni editar

### Changed
- El elemento de texto del lienzo ahora se llama Cuadro de texto en la aplicación y el Tutorial

### Fixed
- Un lienzo bloqueado permanece bloqueado después de salir y volver a abrirlo
- Los controles de etiqueta y cuadro de texto bloqueados ahora aparecen deshabilitados y no aceptan ediciones
- La barra de dictado ahora se encuentra en la columna derecha del lienzo y ya no cubre las tarjetas del inspector
- Las tarjetas altas del inspector se desplazan para que sus botones sigan siendo accesibles
- La franja de arrastre del widget se oculta en un lienzo bloqueado

## [0.29.0] - 2026-12-05

### Added
- Los Widgets del lienzo te permiten añadir herramientas interactivas a un lienzo y editar su HTML, CSS y JavaScript con una vista previa en vivo
- Puedes insertar un Widget desde la barra de herramientas del lienzo, elegir En blanco, Calculadora o Lanzador de dados, o pegar HTML completo para crear uno
- Los ajustes del Widget te permiten establecer el tamaño, Ajustar al contenido, Comportamiento en vivo y acceso a la red desde la barra de herramientas del Widget o el menú del elemento
- El código del Widget se abre en una ventana centrada con pestañas HTML, CSS, JavaScript y Sin procesar, además de Guardar, Ayuda y una vista previa en vivo
- Una barra de consola del Widget y un marcador de error te ayudan a detectar problemas en el código mientras editas
- Los Widgets del lienzo conservan sus propios datos entre recargas, por lo que herramientas simples como la Calculadora recuerdan lo que introdujiste
- Puedes activar un Widget con doble clic, toque, Intro o Activar, arrastrarlo por su tirador y pulsar Esc para volver al lienzo
- Al hacer clic derecho en cualquier parte del lienzo, incluso dentro de un Widget, se abre su menú en la posición del puntero

### Changed
- Los Widgets del lienzo solo se cargan cuando están visibles y ampliados; de lo contrario, se muestra un marcador de posición etiquetado, para que los lienzos grandes sigan respondiendo

### Fixed
- Novedades ahora sigue mostrando versiones más recientes cuando GitHub limita las comprobaciones de actualización, en lugar de depender solo de la solicitud de actualización
- Pulsar Esc en el aviso de red ya no cierra la ventana de código del Widget
- Las etiquetas de la consola del Widget se pueden pulsar y los lectores de pantalla las anuncian una vez
- La plantilla Lanzador de dados y el selector se ajustan a los Widgets estrechos sin recortarse
- Los lienzos que contienen Widgets ahora se restauran correctamente desde las copias de seguridad

## [0.28.0] - 2026-12-04

### Added
- Se añadió una barra del esquema junto al editor para saltar entre encabezados, con un ajuste para mostrarla u ocultarla

### Changed
- Las galerías vacías de Notas y Canvas ahora aparecen con un fundido, igual que la Biblioteca vacía

## [0.27.5] - 2026-12-04

### Fixed
- El texto escrito inmediatamente después de un enlace ahora permanece fuera de la etiqueta del enlace
- En Linux, un panel de permisos cerrado ya no vuelve a aparecer con la altura que tenía abierto
- Plugin Clock: Omitir un Pomodoro que está en marcha o en pausa ahora lo cuenta para los Pomodoros de hoy

## [0.27.4] - 2026-12-03

### Added
- Plugin Reader: las filas de la estantería muestran el tamaño del archivo y el tiempo restante de cada Documento

### Changed
- Plugin Reader: el menú de un Documento muestra su autor, formato, tamaño del archivo, progreso y tiempo restante
- Plugin Reader: los PDF grandes se abren más rápido

### Fixed
- Las tarjetas de Nota y Capítulo en un Lienzo crecen para mostrar líneas completas de su título y vista previa
- Al iniciar, Maibuk se abre directamente donde lo dejaste
- Plugin Reader: los menús y elementos emergentes se cierran al pulsar fuera de ellos
- Plugin Reader: en Android, el selector de Zonas táctiles explica el paso de página con las teclas de volumen
- Plugin Reader: el botón del panel lateral se llama Contenido, marcadores y subrayados
- Plugin Reader: Quitar del estante indica el tiempo de lectura del Documento

## [0.27.3] - 2026-11-30

### Fixed
- El botón de Página de descarga ahora muestra un icono de enlace externo
- Plugin Reader: las barras de lectura siguen visibles hasta que las descartas con Escape, M, Enter o un clic en el centro
- Plugin Reader: la celda Finalizado de la tabla Por documento sigue alineada con su fila

## [0.27.2] - 2026-11-30

### Fixed
- Plugin Reader: el panel de Contenido y Marcadores, la barra de búsqueda y la tarjeta de contraseña usan los colores del tema de Maibuk
- Plugin Reader: la cinta de marcadores, los mensajes de carga y error y los puntos de nota de los subrayados en PDF usan los colores correctos

## [0.27.1] - 2026-11-30

### Fixed
- Plugin Reader: las barras y los menús usan el tema de Maibuk; solo la barra de estado, el menú para el texto seleccionado y Buscar la palabra mantienen el Tema de lectura

## [0.27.0] - 2026-11-30

### Added
- Las notificaciones fijas tienen un botón de cierre y te llevan a lo que anuncian
- Plugin Reader: el Estante muestra tu biblioteca en vista de cuadrícula, lista o compacta, con ordenación, filtros, búsqueda y una vista guardada
- Plugin Reader: las Colecciones agrupan Documentos, con una tira, un selector, diálogos y arrastrar y soltar
- Plugin Reader: importa archivos o una carpeta en segundo plano, con una tarjeta de progreso, un reporte y portadas añadidas después
- Plugin Reader: las importaciones ofrecen Mantener ambos, Reemplazar y Omitir ante colisiones, y pueden colocar una carpeta en una Colección
- Plugin Reader: lee con solo la página y una barra de estado, y muestra las barras de lectura con un toque en el centro, M o Enter
- Plugin Reader: los Diseños de zonas táctiles y los deslizamientos pasan páginas, con un selector que previsualiza cada diseño
- Plugin Reader: Temas de lectura Claro, Sepia, Oscuro y Negro, además de un Modo tinta electrónica
- Plugin Reader: ajustes de texto para tamaño, interlineado, márgenes, alineación, división de palabras y espaciado, para todos los Documentos o uno solo
- Plugin Reader: elige fuentes de la editorial, integradas, del sistema o importadas
- Plugin Reader: aplica tu propio CSS a un Documento con Estilo personalizado; las reglas no seguras se eliminan y se indican por línea
- Plugin Reader: la Vista de código muestra una sección tal como está en el archivo o tal como se ve, con copia al portapapeles
- Plugin Reader: Marcadores y un panel lateral, que se abren con B, Shift+B o T
- Plugin Reader: Subrayados con notas, guardados por Documento, y un menú para el texto seleccionado
- Plugin Reader: los Subrayados funcionan en PDF que tengan una capa de texto
- Plugin Reader: una lista de Subrayados con Enviar a Nota y Exportar Markdown
- Plugin Reader: Buscar la palabra muestra una definición y un enlace a Wiktionary
- Plugin Reader: una pestaña de Estadísticas y estadísticas de lectura por Documento, incluidas las palabras por minuto
- Plugin Reader: Sesiones de lectura y estimaciones de tiempo restante en la barra de estado
- Plugin Reader: pasa páginas con las teclas de volumen en Android
- API de Plugin: los Plugins pueden elegir una carpeta o varios archivos, buscar una palabra, consultar la apariencia de un Documento y reclamar las teclas de volumen en Android

### Changed
- Los Plugins en Android se ejecutan aparte de la app, así que un Plugin atascado ya no la congela
- Plugin Reader: los controles de lectura están ahora en Más opciones de lectura, y las barras superior e inferior sustituyen a la antigua barra de herramientas
- Plugin Reader: la pantalla completa ahora también oculta las barras del sistema de Android

### Fixed
- Una actualización de un Plugin integrado interrumpida al cerrar la aplicación ya no deja el Plugin atascado en revisión
- En Android, el selector de archivos ya no oculta los archivos CBZ
- Maibuk ya no muestra una pantalla en blanco si una página deja de funcionar en segundo plano
- Los Plugins ya no se marcan como que no responden cuando el propio Maibuk estaba ocupado
- Plugin Reader: hacer clic o tocar una fila del Estante abre su Documento, como hace Enter
- Plugin Reader: Enter y Espacio abren la entrada enfocada del Índice
- Plugin Reader: los atajos vuelven a funcionar después de cerrar Buscar u otro panel
- Plugin Reader: el menú para el texto seleccionado se abre debajo de Buscar en lugar de cubrirlo
- Plugin Reader: las filas de marcadores y los chips y botones de Subrayados son legibles en el tema oscuro
- Plugin Reader: Buscar en el Documento responde a Ctrl/Cmd+F, y la búsqueda del Estante sigue los Atajos personalizados
- Plugin Reader: Escape en una búsqueda sin coincidencias te devuelve a la fila del Estante
- Plugin Reader: las tarjetas de la cuadrícula del Estante en tamaños Pequeño y Grande muestran su insignia, título y detalles en su sitio
- Plugin Reader: una segunda copia de un archivo en una misma importación informa del mismo resultado que la primera
- Plugin Reader: los PDF muestran su título real en lugar de un nombre de capítulo
- Plugin Reader: se puede acceder a los Detalles del reporte de importación con Tab, y las Hojas ya no quedan cubiertas por la tarjeta de importación

## [0.26.2] - 2026-11-22

### Fixed
- Intro en un campo de texto espera a que termines de componer la palabra
- Cambiar el nombre de un Capítulo o una Nota en una lista sigue funcionando con las flechas y la selección con el ratón
- Plugin Reader: los EPUB con muchas imágenes se abren en dispositivos de tinta electrónica lentos sin que Reader deje de responder

## [0.26.1] - 2026-11-22

### Fixed
- Los interruptores para activar un Plugin y Recordar mantienen su forma de píldora y el tamaño de su pista en pantallas táctiles, con áreas táctiles más grandes
- Las páginas de Echoes, Maps y MCP Server ya no muestran una fila de título redundante y conservan un encabezado accesible

## [0.26.0] - 2026-11-22

### Added
- Modo tinta electrónica: colores en escala de grises, superficies planas y sin indicios que dependan solo del color, con un interruptor en La aplicación, un Comando y un paso del tutorial de Apariencia
- Movimiento reducido sigue los cambios de la preferencia del sistema en toda Maibuk y desactiva animaciones, transiciones y desplazamiento suave

### Changed
- Los estados de sincronización ahora se distinguen por icono y también por color
- API de Plugin: los Plugins pueden leer la preferencia de movimiento del autor para adaptar lo que muestran

### Fixed
- Las páginas de Plugins usan correctamente la altura disponible en diseños estirados y junto a otro contenido
- Mientras arrastras una fila de la barra de herramientas, los botones para añadir un separador se ocultan
- El interruptor de Modo tinta electrónica y los botones presionados muestran bien su estado
- Plugin Maps: Maps funciona en Android, con transferencia y guardado de archivos fiables
- Plugin Reader: los PDF se abren en Android, incluidos los protegidos con contraseña, con acceso a los archivos que eliges
- Plugin Reader: si un PDF no se carga lo indica, y un Documento que agota el tiempo de espera sigue pudiéndose abrir

## [0.25.0] - 2026-11-21

### Added
- Las notificaciones programadas de los Plugins llegan a tiempo en Android
- Plugin Clock: un Temporizador, ciclos Pomodoro, un Cronómetro y Alarmas
- Plugin Clock: ciclos Pomodoro con alertas, un botón de alternancia, un recuento diario y ajustes con restablecimiento a los valores predeterminados
- Plugin Clock: un Cronómetro con vueltas que se conservan tras reiniciar
- Plugin Clock: las Alarmas se repiten entre semana y mantienen su hora con el cambio de horario
- Plugin Clock: un aviso al iniciar si se perdió una alarma y una confirmación antes de eliminar
- Plugin Clock: un ajuste de reloj de 24 horas, activado de forma predeterminada, en la pestaña Alarmas y en el editor de alarmas
- API de Plugin: los Plugins pueden enviar notificaciones del sistema al momento o a una hora elegida, con tu permiso

### Changed
- Cada Plugin puede tener hasta 20 notificaciones pendientes; las horas que ya pasaron se muestran enseguida
- Plugin Clock: la página de Clock sigue el tema de la aplicación, con un foco más claro, texto más grande y un diseño para teléfono
- Plugin Clock: se abre en Pomodoro y recuerda la última pestaña en cada dispositivo
- Plugin Clock: el editor de alarmas comprueba las horas y los minutos, señala el primer campo no válido y permite guardar una vez corregido
- Plugin Clock: la línea de la próxima alarma omite las unidades cero, por lo que dice «en 2 h»
- Plugin Clock: sombras más ligeras en los diálogos de Alarmas, eliminación y ajustes de Pomodoro
- Plugin Clock: las barras de desplazamiento siguen el tema de la aplicación, también en modo oscuro en Linux
- API de Plugin: las notificaciones programadas de un Plugin se cancelan si se desactiva, se elimina o pierde permisos

### Fixed
- Pulsar una notificación en Android abre el Plugin correcto, incluso desde un inicio en frío
- El permiso de notificaciones denegado y los ID de notificación coincidentes entre Plugins se gestionan correctamente
- Plugin Clock: las alertas de Pomodoro suenan al terminar una fase y el recuento diario se reinicia a medianoche local
- Plugin Clock: el Cronómetro no registra vueltas negativas si el reloj retrocede
- Plugin Clock: las flechas se mantienen dentro de los campos de Clock y el editor de alarmas conserva el foco tras hacer clic fuera
- Plugin Clock: se rechazan duraciones del Temporizador superiores a 99:59:59

## [0.24.1] - 2026-11-20

### Changed
- El Editor de atajos se dibuja más rápido con las frases de voz listas para cada idioma

### Fixed
- En el teléfono, cerrar el panel de Capítulos mientras se abre ya no lleva el cursor hacia él
- Cambiar entre Maibuk y las páginas de Plugin mantiene el cursor donde estaba
- Al pulsar un campo justo cuando se cierra una ventana de Plugin, el cursor se queda allí

## [0.24.0] - 2026-11-19

### Added
- El selector de Referencias de lienzo tiene pestañas para Notas, Libros, Capítulos, Lienzos, Mapas, Documentos y Plugins
- Los Mapas eliminados y los Documentos quitados de la Estantería muestran un estado faltante en las Referencias de lienzo
- Las tarjetas de Referencia de lienzo muestran Libros, Capítulos, Lienzos, Mapas, Documentos y Notas, con estados presente, faltante, no disponible y sin resolver
- Las fuentes de Plugin reciben una tarjeta genérica de Referencia de lienzo con icono de la fuente, título, subtítulo y acción Abrir
- Las tarjetas de Referencia de lienzo admiten vistas previas horizontales y verticales
- Un enlace Volver regresa al Lienzo que abrió un Libro, Capítulo, Lienzo, Mapa, página de Lectura o página de Plugin
- Plugin Maps: las tarjetas de Referencia de lienzo muestran una vista previa del Mapa
- Plugin Reader: las tarjetas de Referencia de lienzo muestran la portada de un Documento
- API de Plugin: los Plugins pueden ofrecer Referencias de lienzo y volver con `navigation.return`, `navigation.returnTargetChanged`, `pluginPage.back`

### Changed
- Las Referencias de lienzo reemplazan los antiguos enlaces de nota; los enlaces guardados, los atajos y las frases de voz usan Añadir referencia
- Los Plugins deshabilitados muestran una Referencia de lienzo no disponible sin cambiar el Lienzo; se resuelve cuando el Plugin vuelve
- Las páginas de Mapas y Lectura usan su propio control Volver para regresar al Lienzo después de guardar
- Los puertos de conexión de las Referencias de lienzo permanecen visibles y las portadas de los Libros se mueven con sus tarjetas

### Fixed
- El Lienzo actual se guarda antes de abrir otro, para no perder ediciones ni cargar Lienzos obsoletos
- Los enlaces profundos de Capítulo esperan a que se carguen los Capítulos del Libro de destino
- Las etiquetas de las Referencias de lienzo se conservan al cambiar el destino y Abrir se desactiva para referencias faltantes o no disponibles
- Las Referencias de lienzo se consultan de nuevo cuando un Plugin vuelve y las respuestas Presente antiguas no persisten
- Una Referencia de lienzo de Documento falla solo cuando no se puede leer la Estantería, no cuando falta
- Las lecturas fallidas de Notas o Plugins y las aperturas fallidas ya no marcan todas las Referencias como faltantes, y se pueden reintentar

## [0.23.1] - 2026-11-18

### Added
- Plugin Reader: suelta un archivo en el Estante o en un Documento abierto para leerlo
- API de Plugin: los Plugins reciben los archivos soltados en sus páginas en web y escritorio, con acceso limitado a los últimos archivos soltados

### Fixed
- Una posición de lectura guardada permanece con su Documento al cambiar de Documento
- Los bordes de la tabla permanecen visibles al pasar el cursor por una fila
- Soltar un archivo en un diálogo sobre una página de Plugin ya no lo envía al Plugin

## [0.23.0] - 2026-11-16

### Added
- Coloca una imagen en un Lienzo desde la barra de herramientas o con la tecla I
- Añade, reemplaza y edita el texto alternativo de las imágenes de Lienzo en un cuadro de diálogo
- Suelta archivos de imagen en un Lienzo para colocarlos allí
- Pega una imagen desde cualquier fuente en un Lienzo o en un Capítulo, incluso desde administradores de archivos de escritorio
- Da a las conexiones de Lienzo un color, un grosor y un estilo de línea sólida, discontinua o punteada
- Restablece el color de una conexión al valor del tema, con vista previa en vivo y un paso de deshacer por cambio
- Los comandos de imágenes de Lienzo tienen frases de voz

### Changed
- Las barras de título anchas del editor de libros etiquetan Exportar, Diseñar portada y Ajustes del libro
- Las exportaciones a EPUB y PDF conservan la alineación y el ancho de las imágenes
- Las imágenes nuevas se alinean a la izquierda; las guardadas conservan su alineación
- Los controles de ancho de imágenes sin ancho guardado parten de lo dibujado y esperan a que la imagen se cargue
- Las barras de herramientas de las imágenes se sitúan junto a la imagen y se ajustan a su contenido
- Las conexiones seleccionadas muestran un halo para que su color siga siendo visible
- Las puntas de flecha y el espaciado de guiones de las conexiones crecen con el grosor de la línea

### Fixed
- Las imágenes pegadas conservan su ancho en lugar de llenar la página
- Arrastrar desde las esquinas ya no duplica el movimiento de las imágenes alineadas a la izquierda o a la derecha
- Los nodos de texto de Lienzo conservan las imágenes pegadas en ellos
- Las imágenes de los nodos de texto de Lienzo en reposo conservan el tamaño del editor
- Un pegado que empieza en un nodo de texto nunca crea una imagen de Lienzo
- Un pegado de imagen fallido muestra un aviso en lugar de fallar sin avisar
- Con una imagen seleccionada, la barra de herramientas de selección se aparta dentro de los nodos de texto
- Las puntas de flecha sin color y las conexiones seleccionadas conservan el color de línea del tema
- Los bloques de código Markdown ya no ponen en cursiva el texto después de guiones bajos dentro de una palabra
- Reemplazar una imagen de Lienzo conserva su texto alternativo

## [0.22.2] - 2026-11-15

### Fixed
- Limpiar el aviso obsoleto de actualización de un Plugin al reemplazarlo, conservarlo, revisarlo o eliminarlo en Ajustes
- El cuadro de diálogo Diccionario carga imágenes y audio de pronunciación mediante HTTPS

## [0.22.1] - 2026-11-14

### Added
- Plugin Maps: una nueva etiqueta de Mapa usa la fuente elegida antes para ese Mapa, recurre a IM Fell English si falta y conserva la elección

### Fixed
- Los cambios en los paneles de Plugin se aplican en el orden en que ocurrieron
- Las páginas de Plugin ya no crecen un píxel cada vez que se miden sus paneles
- Plugin Maps: los elementos del Mapa se recortan a la página y los nuevos elementos, textos, rellenos y trazos empiezan dentro de ella
- Plugin Maps: los elementos colocados con el teclado se ajustan a la página cuando la vista se desplaza fuera de ella

## [0.22.0] - 2026-11-14

### Added
- Plugin Maps: una lista de Mapas con vistas previas, filtros de Libros, crear, renombrar, eliminar, un estado vacío y una entrada en el menú de elemento de Libro
- Plugin Maps: un editor de Mapas a página completa con herramientas, deshacer y rehacer, guardado automático, zoom, desplazamiento, una lista de Elementos, Propiedades y atajos
- Plugin Maps: Líneas de mapa con estilos de línea, herramientas Lápiz y Borrador, Rugosificar, borrar, dividir y arrastrar para mover
- Plugin Maps: herramientas Elipse, Rectángulo y Polígono con geometría editable
- Plugin Maps: Rellenos con cubo y Rellenos de área con Borde suave, textura, dispersión y seguimiento de caras en vivo
- Plugin Maps: Sellos y una cuadrícula de Insertar con barras de escala, recoloración y subidas para Sellos personalizados, Rellenos personalizados e Imágenes de mapa
- Plugin Maps: Etiquetas de mapa con fuentes incluidas, manijas de curvatura, ancho automático o fijo y edición en el Mapa
- Plugin Maps: manijas y gestos con dos dedos para mover, redimensionar y girar elementos del Mapa
- Plugin Maps: Estilos de mapa con sobrescrituras de color por elemento y muestras de Estilo
- Plugin Maps: Plantillas de mapa con un selector Iniciar desde, incluida una plantilla de Cuba
- Plugin Maps: exportación a PNG y SVG y Mapas colocados en Capítulos o Notas
- Plugin Maps: una herramienta Mano para desplazar, un editor flotante de escritorio y un diseño estrecho
- API de Plugin: las páginas de Plugin tienen controles deslizante y selector de color, y los Plugins pueden guardar archivos en escritorio, web y Android

### Changed
- El Atajo de Libros es ahora G B
- Plugin Maps: abre un Mapa al hacer clic en su tarjeta, con un icono al pasar el cursor en lugar de un botón Abrir
- Plugin Maps: las nuevas Etiquetas de mapa empiezan vacías con un marcador de posición en cursiva localizado
- Plugin Maps: Propiedades se sitúa encima del zoom, se desplaza internamente y se minimiza a un botón de restaurar
- Plugin Maps: las filas de Capas muestran el nombre sobre el tipo, con un alternador de ojo y un menú Más acciones
- Plugin Maps: cambiar de Seleccionar a otra herramienta borra la selección actual
- Plugin Maps: el desplazamiento mueve la vista al instante y confirma la posición final al soltar

### Fixed
- Las teclas de atajo y las flechas llegan a los Comandos de una página de Plugin
- Plugin Maps: teclear justo después de colocar una Etiqueta de mapa escribe en ella, y el doble clic la edita
- Plugin Maps: los marcadores de posición y los contornos de selección multilínea no recortan ni cruzan el texto
- Plugin Maps: las manijas de las Etiquetas de mapa se alinean con la línea base de la etiqueta
- Plugin Maps: los mosaicos de Sellos llenan sus columnas en la aplicación de escritorio para Linux
- Plugin Maps: las manijas permanecen visibles en todos los niveles de zoom con un comportamiento coherente
- Plugin Maps: el Cubo rechaza los Rellenos bloqueados
- Plugin Maps: levantar el dedo del Mapa ya no convierte el siguiente toque en un desplazamiento
- Plugin Maps: los filtros de Libros y el foco de los diálogos de renombrar o eliminar se conservan
- Plugin Maps: las Plantillas de mapa de geografía real caben en la página y las rosas de los vientos siguen los colores del Estilo de mapa

## [0.21.0] - 2026-11-06

### Added
- Los nodos de texto de Lienzo y el Efímero ejecutan atajos del editor y comandos de la Paleta de comandos
- Los nuevos comandos cubren Buscar y Reemplazar, Insertar enlace, imágenes, notas al pie, Símbolos y Buscar palabra
- Más comandos cubren reglas horizontales, sangría de primera línea, quitar formato, Corrector ortográfico, diccionarios y color de texto
- Añadir Color de texto, Fuente, Altura de línea y alineación como controles de la barra de herramientas de selección
- Los nodos de texto de Lienzo reciben menús del editor, diálogos de enlace y acciones de enlace, con pulsación larga en pantallas táctiles
- Abrir el menú de un nodo de texto con Shift+F10 y recorrer las burbujas de formato con Alt+F10 y las flechas

### Changed
- Los atajos del editor y los comandos de la Paleta de comandos actúan sobre el editor usado por última vez
- Los nodos de texto de Lienzo permanecen en modo edición mientras la barra de búsqueda o un diálogo estén abiertos
- La barra de búsqueda del Efímero se acopla arriba y tiene su propia línea en los paneles laterales estrechos
- La barra de búsqueda del Lienzo se sitúa encima del Lienzo, fuera de la columna de Herramientas
- La barra de herramientas de selección se desplaza horizontalmente cuando sus controles no caben
- Los campos Fuente y Altura de línea solo se confirman con Enter o al elegir de la lista, con un foco de teclado predecible

### Fixed
- Los enlaces de los nodos de texto en reposo ya no capturan Tab
- Las selecciones hechas justo después de abrir un nodo de texto se conservan, incluidas las de Inicio y Mayús+flecha
- Conectar y Eliminar funcionan desde un nodo del Lienzo enfocado y un nodo de texto abierto es el editor de los comandos de la Paleta de comandos
- Escape en la barra de búsqueda ya no cierra también el panel lateral del Libro
- Los campos Tamaño, Fuente y Altura de línea de la barra de herramientas del editor dejan de volver a aplicar un valor mantenido al perder el foco, con Escape o con Enter
- El contraste de Color de texto, Resaltado y el lápiz del Lienzo se comprueba con los colores del tema y el fondo del Lienzo
- Las burbujas de formato de los nodos de texto permanecen enfocadas al pulsar un campo y confirman el texto al salir hacia el Lienzo
- Los menús del editor se anclan en el cursor dentro de los nodos de texto y al desvincular se elimina solo el enlace duplicado correcto
- El relleno de los nodos de texto ya no muestra el menú del navegador e Inspeccionar y Buscar palabra se ocultan en sus menús

## [0.20.0] - 2026-11-04

### Added
- La exportación a PDF puede descargar e incrustar fuentes Noto Serif y Noto Serif CJK para el texto que las fuentes integradas no pueden mostrar
- La exportación a PDF advierte antes de producir texto ilegible, sugiere EPUB o Markdown cuando ninguna fuente lo cubre y ofrece continuar o cancelar
- El Corrector ortográfico puede descargar diccionarios verificados para diez idiomas y conservarlos hasta que se eliminen

### Changed
- El Corrector ortográfico ahora usa Hunspell WASM, con un mejor manejo de palabras compuestas alemanas y neerlandesas
- El Corrector ortográfico informa cuando un idioma no tiene Diccionario del corrector ortográfico y omite palabras fuera de su sistema de escritura
- El recuento de palabras trata cada letra Han o kana como una palabra; los recuentos en inglés y español no cambian
- Las Métricas anteriores no se modifican y los recuentos guardados de los Capítulos se actualizan en el próximo guardado
- La búsqueda de palabras completas tiene en cuenta Unicode para letras, marcas, números, guiones bajos, Han y kana
- El modo Regex conserva sus límites ASCII anteriores para los patrones que los necesitan
- El Idioma de escritura conserva etiquetas exactas como pt-BR para Libros y Notas, aparte del idioma de la aplicación
- El Corrector ortográfico, Buscar palabra y Dictado usan la subetiqueta base del Idioma de escritura; Tipografía la usa para las comillas francesas y alemanas
- El Corrector ortográfico y el selector de Idioma del Libro muestran una etiqueta guardada incluso cuando no está en la lista

### Fixed
- Las exportaciones a PDF ya no imprimen un signo de copyright para los enlaces de retorno de notas finales
- La búsqueda ya no cuenta un rango vacío dentro de caracteres kana o Hangul descompuestos
- Las Notas conservan su Idioma de escritura cuando se mueven

## [0.19.5] - 2026-11-03

### Added
- Los elementos marcados de la Lista de Tareas se pueden mover al principio o al final desde el menú del editor o el botón ⋯, y las posiciones de dictado se conservan al deshacer y rehacer
- Los Nodos de texto y las Referencias de nota se pueden colocar en el Lienzo con herramientas preparadas; al colocar se vuelve a Seleccionar y se abre el elemento nuevo
- Los Nodos de texto vacíos nuevos no entran en el historial ni en los guardados hasta que contengan texto

### Fixed
- El idioma del corrector ortográfico del Efímero se aplica en todo el editor, la barra de herramientas, los Signos de apertura y el Incrustado durante toda la sesión
- Se puede acceder con el teclado a las opciones del idioma del corrector ortográfico
- El Efímero ya no se abre en una página en blanco
- Los bloqueos de desplazamiento de los modales se aplican solo cuando la página puede moverse, evitando restilizados y ralentizaciones innecesarios en Lienzos densos
- El botón ⋯ de la Lista de Tareas sigue disponible durante los redibujados del editor
- Los menús del editor se abren en la posición del puntero al hacer clic cerca de la parte inferior de la pantalla
- Al abrir una nota desde un Lienzo se muestra la carga de inmediato, en lugar de quedarse colgado con notas largas
- Las vistas previas de las notas leen solo el inicio del texto, para que las notas largas no hagan trabajo de maquetación extra
- Si falla la apertura de una nota, se vuelve a la galería en lugar de mostrar la nota anterior bajo la nueva dirección

## [0.19.4] - 2026-11-01

### Fixed
- Las tarjetas, los diálogos y los campos vuelven a tener contornos visibles en el tema oscuro
- Los bordes del tema oscuro se suavizan para mejorar el contraste con el fondo
- Los bordes de las tablas, el chip de actualización y las insignias de estado coinciden con el tema claro
- El chip de actualización oscuro tiene un fondo opaco para que se lea sobre el logotipo de Ajustes

## [0.19.3] - 2026-11-01

### Fixed
- El mensaje de confirmación de eliminación se mantiene dentro de la tarjeta del Lienzo de altura fija, de modo que sus botones ya no se desbordan ni se dividen en líneas

## [0.19.2] - 2026-11-01

### Added
- Un editor visual de Personalizar barra de herramientas con diseños separados para Barra de herramientas y Selección
- El modo de movimiento por teclado reordena los botones: Enter recoge y suelta, las flechas mueven y Escape cancela
- Los botones de la barra de herramientas se pueden organizar arrastrando y soltando con el puntero
- Una bandeja permite ocultar botones de la barra de herramientas

### Changed
- La Barra de herramientas de selección mantiene su propio orden de botones, independiente de la barra principal
- Las cuadrículas con salto de línea se mueven a Izquierda/Derecha en orden de lectura y Arriba/Abajo por posición

### Fixed
- Al soltar un botón solo se eliminan los separadores que la mudanza deja redundantes, y se conservan los separadores de borde guardados y los que están junto a botones ocultos
- Escape abandona la vista previa de la disposición antes de cerrar el diálogo Personalizar barra de herramientas

## [0.19.1] - 2026-11-01

### Added
- Los modelos de Dictado Canary y Nemotron están disponibles en escritorio mediante el motor sherpa-onnx
- Los modelos de Dictado instalados que ya no están en el catálogo permanecen en la lista con una opción Eliminar

### Changed
- Las filas de modelos de Dictado muestran el nombre del modelo, los idiomas compatibles, una vista previa en vivo y su origen
- Se usa menos memoria en reposo: la Sincronización y el corrector ortográfico se pausan, el modelo de Dictado se descarga tras usarse y los recursos inactivos consumen menos
- El inicio es más rápido y la aplicación ocupa menos, con pantallas que se cargan en la primera visita y una compilación de lanzamiento más ligera
- El Editor de Libros se abre más rápido porque las herramientas de exportación a PDF e imágenes se cargan solo cuando se exporta

### Fixed
- Reiniciar trae de vuelta la ventana principal cuando Maibuk se inició al iniciar sesión
- Las sesiones de Sincronización guardadas se comprueban al iniciar para que la Sincronización automática comience enseguida, sin esperar a que la ventana obtenga el foco ni al intervalo de keep-alive

## [0.19.0] - 2026-10-31

### Added
- El Uso de recursos opcional en Ajustes > Ventana muestra el uso de CPU, RAM y almacenamiento de Maibuk en la bandeja y en Ajustes

### Changed
- El menú de la bandeja está completamente localizado

### Fixed
- Las barras de desplazamiento nativas y los controles siguen el tema oscuro, con un estilo coherente en todas las áreas con desplazamiento
- El Uso de recursos solo mide los datos de Maibuk y la Carpeta de copias aprobada
- El Uso de recursos ya no muestra valores obsoletos tras un apagado/encendido rápido
- Plugin Reader: en Firefox, Mayús+Tab ahora saca el foco de la página en lugar de atraparlo

## [0.18.0] - 2026-10-30

### Added
- Actualizaciones dentro de la aplicación en Linux y Windows, desde Novedades o el comando Actualizar Maibuk
- Una insignia de actualización muestra el progreso de la descarga, con un porcentaje junto a la barra
- En Windows, la actualización descarga y verifica el instalador y luego ofrece Reiniciar para actualizar o Más tarde
- Reiniciar aplica las ediciones pendientes y espera a las copias de seguridad y la Sincronización antes de reiniciar o instalar una actualización

### Changed
- La barra de descarga de actualizaciones usa el estilo ámbar del chip New y respeta la reducción de movimiento
- Las actualizaciones de Windows se instalan en modo pasivo para que el instalador muestre su propio progreso
- Elegir Más tarde mantiene la actualización disponible y cierra Novedades
- Se puede volver a abrir Novedades desde la insignia de actualización mientras se descarga

### Fixed
- Los fallos de actualización muestran los mensajes de error reales del actualizador y una guía más clara para el inicio de sesión cancelado y las instalaciones fallidas
- Reiniciar explica cuándo no se puede guardar la última edición y mantiene disponible la opción de reiniciar
- Reintentar se oculta cuando la actualización no se puede recuperar
- Actualizar Maibuk se oculta de la Paleta de comandos cuando no es posible ninguna actualización
- El porcentaje de descarga permanece junto a la barra de progreso en lugar de desplazarse fuera de la vista

## [0.17.0] - 2026-10-29

### Added
- Un Filtro de notas en la barra lateral de la lista de notas
- Plugin Reader: abre archivos PDF, EPUB, MOBI, AZW3, FB2 y CBZ que elijas, con una estantería de portadas en cuadrícula
- Plugin Reader: desplazamiento continuo para PDF, activable desde la barra de herramientas o un comando
- Plugin Reader: lectura a pantalla completa desde la barra de herramientas o F, con Escape para salir primero
- Plugin Reader: paginación con la rueda en los bordes de página, zoom con Ctrl+rueda y toques y deslizamientos táctiles
- Plugin Reader: una barra de herramientas de iconos con información sobre herramientas y botones de página anterior y siguiente
- API de Plugin: un Plugin puede pedir leer un archivo que elige el autor y liberarlo cuando termina

### Changed
- Los Plugins usan menos memoria al iniciarse
- Plugin Reader: el texto fluido sigue el tema en vivo, sin colores oscuros incrustados al cargar
- API de Plugin: un Plugin puede esperar a que se abra su página para cargarse y puede pedir a la aplicación que ocupe toda la pantalla

### Fixed
- La vigilancia del directorio de Plugins ignora las lecturas de archivos, de modo que los Plugins ya no se recargan en bucle
- Una paleta reabierta mantiene el foco cuando se inicia el último comando
- El popover del Filtro de notas tiene información sobre herramientas, una lista de etiquetas usable con el teclado, una insignia e iconos de etiqueta
- El Filtro de notas mantiene el foco tras Limpiar, funciona con un atajo fuera del editor y cierra las listas de etiquetas con Tab
- Plugin Reader: las páginas PDF se repintan al mostrarse de nuevo en lugar de quedar en blanco
- Plugin Reader: al relanzar en la página de lectura se reabre el Documento que estaba abierto
- Plugin Reader: la coincidencia de búsqueda actual se resalta y se mueve con Siguiente y Anterior
- Plugin Reader: liberar un archivo elegido rechaza archivos desconocidos e informa de fallos de escritura; los Documentos vacíos ya no leen más allá de su fin

## [0.16.0] - 2026-10-24

### Added
- La Búsqueda de la Biblioteca recorre toda la Biblioteca y muestra fragmentos, recuentos de resultados y el progreso de la indexación
- La paleta de comandos abre Comandos con `>` y la Búsqueda de la Biblioteca sin prefijo
- Coincidir mayúsculas y minúsculas, Palabra completa y Regex están disponibles en el campo de Búsqueda de la Biblioteca
- Un resultado de la Búsqueda de la Biblioteca se abre en su primera coincidencia en Buscar y Reemplazar, o abre el Lienzo de la Nota desde su tarjeta
- Las Notas de la versión están disponibles en todos los idiomas de la aplicación, con el idioma del autor como respaldo para versiones más recientes
- API de Plugin: los Plugins pueden buscar en la Biblioteca con `library.search`, y MCP incorpora la herramienta `search_library`

### Changed
- La Biblioteca web almacena datos y busca de forma más fiable
- La Búsqueda de la Biblioteca y Buscar y Reemplazar ignoran los acentos

### Fixed
- La Biblioteca web carga su código de base de datos incluido en lugar de obtenerlo en línea, lo que evita errores de carga
- La Biblioteca de tutoriales se abre correctamente después de cargar la exportación a EPUB
- La Biblioteca de escritorio se abre con su índice de búsqueda listo
- Restablecer todo en el Editor de atajos deja el foco en el campo de búsqueda
- Arrastrar una Nota en una lista ordenada ya no la quita de la barra lateral
- Una Búsqueda de la Biblioteca escrita mientras se reconstruye el índice se ejecuta de nuevo cuando termina la indexación
- API de Plugin: buscar en la Biblioteca por Libro con `library.search` devuelve páginas exactas

## [0.15.2] - 2026-10-23

### Changed
- La pantalla de inicio usa el tema elegido desde el primer momento, con un tema de inicio guardado y texto de carga en el idioma de la aplicación
- La ventana de escritorio se abre con el fondo del tema en lugar de blanco

### Fixed
- La ventana principal aparece solo después de que su página se haya cargado, con un respaldo, para que al abrir la aplicación no aparezca un destello blanco
- Las vistas incrustadas aplican su propio tema desde el primer momento

## [0.15.1] - 2026-10-22

### Added
- Los Plugins detenidos muestran un marcador de advertencia y el motivo en la barra lateral, en escritorio y móvil
- Un panel de Plugin detenido muestra el motivo con las acciones Reintentar y Revisar en Ajustes
- Las entradas guardadas en la barra lateral de los Plugins activados que se rechazaron siguen marcadas para el siguiente inicio
- Las Notas editadas hoy muestran la hora del día en las filas de la barra lateral, con la fecha completa al pasar el puntero y en la fila enfocada

### Changed
- El diálogo de enlace llama «En Maibuk» a los destinos internos en lugar de «En este libro»

### Fixed
- El foco restaurado de la ventana ya no muestra anillos de foco de teclado tras Alt+Tab, clics en la barra de tareas o al restaurar la ventana con el ratón
- Al eliminar un Libro o Capítulo también se elimina lo que depende de él en todas las plataformas: enlaces, metadatos, estilos, recursos y Capítulos
- La Galería de Notas, la Biblioteca y las galerías de Lienzos ya no se reordenan solas
- Las entradas de barra lateral de los Plugins activados aparecen de inmediato en lugar de esperar a la sincronización de inicio o a las comprobaciones de sesión

## [0.15.0] - 2026-10-22

### Changed
- Las Versiones ahora comparten el texto sin cambios de Capítulo y Portada, de modo que cada parte se guarda una sola vez y la Biblioteca ocupa menos espacio
- Todos los dispositivos y el servidor de sincronización mantienen la misma retención de Versiones: los 10 Puntos de control más recientes del último día
- La retención de Versiones conserva un Punto de control por día durante 14 días y uno por semana durante 8 semanas
- Las Versiones nombradas, los Puntos de control anteriores a una Restauración y los Puntos de control de Plugin se conservan siempre
- La retención de Versiones se aplica antes de recibir cambios durante la sincronización, y los Puntos de control que descarta nunca vuelven a aparecer
- Al iniciar, la Biblioteca actualiza su almacenamiento tras una Copia de seguridad de protección: se descartan datos huérfanos y se convierten las filas antiguas por lotes
- Si la Copia de seguridad de protección falla, los datos no se tocan y se avisa al autor
- La actualización del almacenamiento también se ejecuta tras una Restauración, la carga de un Archivo de Base de Datos, un Reinicio o el Tutorial
- Las Copias de seguridad y los Archivos de Base de Datos siguen siendo autónomos, y una entrada antigua de Libro completo cargada sobre contenido compartido se mantiene completa

### Fixed
- Los Puntos de control eliminados por la retención de Versiones ya no reaparecen durante la sincronización

## [0.14.1] - 2026-10-21

### Fixed
- Mantiene los anillos de foco de las filas de la barra lateral totalmente visibles dentro del área desplazable de destinos
- Permite que la navegación por teclado de la barra lateral llegue a destinos fijados como Métricas y Configuración

## [0.14.0] - 2026-10-21

### Added
- Los Plugins que reciben solicitudes HTTP obtienen una dirección de Endpoint de Plugin estable, con un permiso que el autor debe conceder
- Plugin MCP Server: una página con claves de conexión, fragmentos de agente, conexiones activas y un registro de actividad
- Plugin MCP Server: las conexiones leen Libros, Capítulos y Notas con filtros, extractos, ventanas y opciones de formato
- Plugin MCP Server: las conexiones leen los detalles de un Libro y la estructura de sus Capítulos
- Plugin MCP Server: las conexiones crean, editan, mueven y eliminan Capítulos, y escriben Notas
- Plugin MCP Server: las conexiones pueden ser de solo lectura, y se crea un Punto de control antes de la primera escritura en un Libro
- API de Plugin: los Plugins pueden leer y escribir campos de Libros, Capítulos y Notas, reordenar Capítulos, asignar Notas a un Libro con Etiquetas y crear Puntos de control

### Changed
- Un Endpoint de Plugin mantiene su dirección entre inicios y solo se mueve si otra aplicación la está usando
- Las escrituras de Plugins y conexiones nunca sobrescriben ediciones más recientes del autor
- Plugin MCP Server: la regeneración de claves, las claves ausentes, la duración de las conexiones y las horas de actividad aparecen con más claridad en la página

### Fixed
- Un Endpoint de Plugin se cierra limpiamente y maneja solicitudes abandonadas o respuestas sin contenido
- Los Puntos de control creados por Plugins se conservan en lugar de descartarse con los antiguos
- Plugin MCP Server: las conexiones funcionan en más entornos de navegador

## [0.13.2] - 2026-10-20

### Added
- Un ajuste de Signos de apertura en español inserta ¿ y ¡ alrededor de preguntas y exclamaciones mientras escribes
- Un Símbolo elegido se puede copiar desde el diálogo de Símbolos, con Insertar y Copiar en su Menú de elemento

### Fixed
- Un marcador de posición del dictado ya no aparece detrás de una palabra parcial en un Capítulo o una Nota vacíos

## [0.13.1] - 2026-10-19

### Added
- Configuración muestra la versión de cada Plugin junto a su nombre

### Changed
- Las listas largas de Notas, el árbol de Notas, la Galería y las listas de Capítulos siguen respondiendo bien en Bibliotecas grandes
- El editor espera a que termine una ráfaga de escritura antes de actualizarse, para que escribir sea más fluido
- La Paleta de comandos se abre y responde más rápido
- Redimensionar la lista de Capítulos sigue siendo fluido
- Desplazar un Lienzo sigue siendo fluido, con su marca de agua dibujada una vez por nivel de zoom
- Reordenar Capítulos con el teclado sigue siendo fluido

### Fixed
- Cerrar el Menú de elemento del editor ya no roba el foco ni cierra un menú que acaba de reabrirse
- La navegación por teclado llega a los bordes del árbol de Notas y la Galería
- Los encabezados de grupo del árbol de Notas se pueden enfocar y alternar con Intro, y el foco vuelve tras cambiar el nombre en línea
- Las filas de la Paleta de comandos en pantallas táctiles ya no se solapan
- Tras eliminar un Capítulo, el foco de teclado llega al Capítulo siguiente aunque esté fuera de pantalla
- El reordenado por arrastrar y soltar y las animaciones de filas funcionan en listas largas

## [0.13.0] - 2026-10-18

### Added
- La barra lateral de Notas y la Galería tienen un control de Orden con Personalizado, de la A a la Z, de la Z a la A y Última edición
- Un indicador de agarre con flecha hace que la opción Personalizado se lea como un orden
- Plugin Echoes: cada Eco tiene su propio color de resaltado con una paleta Okabe-Ito adaptada
- Plugin Echoes: un menú de paletas ofrece los colores Okabe-Ito, Vivos y Suaves
- Plugin Echoes: el interruptor de resaltados de ecos sigue activo entre editores, reinicios y paradas de Plugins
- Plugin Echoes: su propio icono aparece en la barra de herramientas
- API de Plugin: los Plugins pueden dibujar iconos en una cuadrícula de 24 por 24 y añadir hasta 12 muestras de color a las opciones Select

### Changed
- API de Plugin: los Plugins pueden declarar qué versión de la API necesitan

### Fixed
- Las tarjetas de Libros, Notas y Lienzos muestran el cursor de puntero, y las tarjetas de Lienzo oscurecen su sombra al pasar el puntero en lugar de elevarse
- El menú de ortografía ya no cierra la aplicación cuando cambian las sugerencias
- Plugin Echoes: los resaltados funcionan antes de colocar el cursor y en el editor Efímero
- Plugin Echoes: el interruptor de resaltados responde al primer clic tras iniciar la aplicación
- Plugin Echoes: las filas del informe siempre muestran la palabra, con el texto completo al pasar el puntero o al enfocar con el teclado

## [0.12.0] - 2026-10-17

### Added
- Maibuk tiene un sistema de Plugins: instala, activa y gestiona Plugins en Configuración, con filtros, añadir, eliminar, reinstalar, borrar datos y estado
- Los permisos se aprueban tras revisar los archivos del Plugin, con un modo de desarrollo que recarga al detectar cambios
- Los Plugins pueden añadir Comandos, páginas, entradas de la barra lateral, filas de Configuración, botones de la barra de herramientas y Menús de elemento
- Los Plugins pueden mostrar sus propias páginas y controles con el aspecto y el tema de Maibuk
- Los Plugins se ejecutan en Android cuando su autor lo activa, dentro de límites de memoria
- Los Botones de alternancia de los controles de Plugins en la barra de herramientas muestran si el Plugin está listo
- Los autores de Plugins tienen una plantilla, una guía y una Skill de agente para empezar
- Plugin Echoes: encuentra palabras y frases repetidas, con un informe, resaltados en el editor y botones para el eco siguiente y anterior
- API de Plugin: los Plugins pueden leer y escribir la Biblioteca, usar el editor, guardar datos, navegar, notificar y usar la red, el portapapeles y los secretos

### Changed
- Los Plugins integrados empiezan desactivados y con permisos ya concedidos, y Echoes está desactivado por defecto
- Las filas de Plugins en Configuración muestran un distintivo, un interruptor de activación, el nombre en el idioma de la aplicación y los permisos
- Las entradas de Plugins aparecen después de los destinos principales de la barra lateral, con Métricas y Configuración fijadas abajo
- Las vistas se actualizan cuando un Plugin escribe datos, o tras una importación o una Restauración

### Fixed
- En Android, un fallo de la página de la aplicación ya no cierra Maibuk
- Iniciar sesión en Linux ya no muestra dos iconos en la bandeja
- El foco se mueve a la fila de Configuración de un Plugin solo después de que aparezca su control
- La escritura de un Plugin guarda primero los editores abiertos y se detiene con claridad si falla un guardado
- Plugin Echoes: su informe sigue respondiendo bien en Libros largos

## [0.11.0] - 2026-10-09

### Added
- La Vista previa del enlace muestra adónde lleva un enlace sin abrirlo al pasar el puntero o dejar el cursor sobre él
- La Vista previa del enlace incluye Notas, Capítulos, encabezados, Libros y direcciones web con los detalles pertinentes
- Haz clic derecho o pulsación larga sobre un enlace para abrir Editar enlace
- Los lectores de pantalla anuncian adónde lleva un enlace

### Changed
- La Vista previa del enlace carga sus detalles cuando los necesitas y los actualiza tras un cambio, un cambio de Biblioteca o 30 segundos
- La Vista previa del enlace ya no muestra un icono de tipo para Notas, Capítulos, encabezados y Libros
- Editar enlace muestra el destino actual del enlace

### Fixed
- Escribir [[ crea ahora un enlace normal, de modo que la selección de texto, la edición con clic derecho y las vistas previas funcionan
- Elegir una sugerencia de enlace usa los corchetes de cierre ya escritos, y escribir ] cierra la lista
- Las sugerencias de enlace consultan Notas y Libros al abrirse, para que aparezcan los elementos nuevos
- Cerrar un diálogo devuelve el foco sin desplazarse lejos del enlace
- Terminar una selección por arrastre dentro de un enlace ya no abre el enlace
- Los iconos de la Vista previa del enlace se alinean con la primera línea
- La lista de sugerencias de enlace se desplaza para mantener visible la opción resaltada

## [0.10.4] - 2026-10-08

### Added
- Tamaños de la Barra de dictado (Oculta, Compacta, Completa) y una flecha para contraerla hasta el micrófono; Completa sigue siendo el valor predeterminado
- Las flechas del teclado se mueven entre controles y paneles, con F6 para entrar en un panel y un anillo de foco visible
- Todos los paneles tienen un tirador de redimensionado que se usa con flechas, anuncia su ancho o se arrastra con el dedo

### Changed
- Las listas y las cuadrículas de tarjetas son una sola parada de Tab; las flechas llegan a los botones de cada fila o tarjeta
- Arrastrar un tirador de redimensionado cambia el ancho del panel al momento
- Las flechas siguen respondiendo bien en listas y galerías largas

### Fixed
- El botón de ajustes de la Barra de dictado abre la sección Dictado, no Editor
- El anillo de foco del panel se oculta al escribir, usar el ratón o pulsar Escape, hasta que el foco de teclado se mueve de nuevo
- Escape en un tirador de redimensionado devuelve el foco al control anterior
- La lista de Notas pone primero el grupo de fecha editado más recientemente
- Las flechas mantienen los encabezados del esquema dentro de la fila de su Capítulo, permiten que Izquierda salga de una sección de Configuración y aterrizan en el texto, no en el control de tamaño de fuente

## [0.10.3] - 2026-10-03

### Changed
- La Paleta de comandos se abre más rápido
- Reordenar Capítulos, Notas y ajustes de la barra de herramientas con el teclado sigue siendo fluido

### Fixed
- Los destinos de Configuración permanecen visibles en la Paleta de comandos mientras carga la lista de Copias de seguridad
- Pasar de una sección de Configuración a otra sigue siendo fluido durante el desplazamiento rápido
- Los botones de fila de Notas, como Editar, Duplicar y Eliminar, responden a Intro y Espacio en lugar de abrir la Nota
- En el árbol de Notas, Intro abre una Nota, Mayús+F10 abre su Menú de elemento y el foco vuelve tras renombrar
- Decir «nuevo elemento» añade un elemento de lista y «borra eso» elimina el salto de línea nuevo sin borrar la frase de encima
- Cerrar el último diálogo ya no dispara un Comando con la misma tecla

## [0.10.2] - 2026-10-02

### Added
- Las Novedades se abren desde el número de versión en la barra lateral o en Configuración → Acerca de, con las Releases nuevas marcadas como Nuevo y un enlace de descarga
- El Comando `global.openReleaseNotes` funciona desde la Paleta de comandos y por voz

### Changed
- Las comprobaciones de actualización usan Releases publicadas, así que la insignia Nuevo aparece solo cuando están publicadas las compilaciones de todas las plataformas
- Las secciones de Configuración ahora se animan con suavidad en lugar de saltar

### Fixed
- En Linux, el icono de la bandeja restaura las ventanas ocultas o minimizadas, incluso en el primer clic antes de que exista la ventana principal

## [0.10.1] - 2026-10-02

### Added
- Configuración tiene una lista de secciones con búsqueda y un menú de secciones compacto en paneles estrechos

### Changed
- Las secciones de Configuración comparten ahora un mismo estilo de tarjeta y título
- Desplazarse por las secciones de Configuración sigue siendo fluido

### Fixed
- Los menús de texto e imagen permanecen junto al control que los abrió
- El Tutorial mantiene la aplicación en silencio mientras se ejecuta, incluso cuando empieza al cerrar un diálogo
- Insertar, editar y eliminar una nota al pie son cada uno su propio paso de deshacer
- Las secciones de Configuración tienen controles de expansión accesibles
- Tras mover el cursor, los atajos y las teclas de borrado usan su nueva posición
- Pulsar Escape justo después de extender una selección conserva el último paso

## [0.10.0] - 2026-10-01

### Added
- La Paleta de comandos se abre con F1 o Mod+Mayús+P y busca Comandos, Libros, Capítulos, Notas, Lienzos y elecciones recientes
- Dictado sin conexión en la web y en el escritorio de Linux, con modelos en inglés y español, un control en la página y ajustes en Configuración → Dictado
- Los comandos de voz dan formato al texto, permiten moverse por la aplicación y siguen funcionando al cambiar de página
- El dictado también entiende la puntuación dictada, «borra eso», los números, las mayúsculas, Pulsar por nombre y las teclas de foco
- El Vocabulario de dictado y los ajustes de Puntuación dictada por idioma te permiten elegir lo que dices y lo que se escribe
- Cada idioma de dictado puede tener sus propios comandos de voz, y el Editor de atajos permite asignar atajos a cada Comando
- Un selector de color accesible funciona en Configuración, el editor, el Lienzo y el Diseñador de Portada, con avisos de contraste y vista previa en vivo
- Alt+F10 abre la barra de herramientas de la selección
- Las notas al pie se pueden editar y eliminar desde las listas de Notas al pie
- Estado del capítulo aparece en el Menú de elemento de cada Capítulo
- La lista de Notas se puede reordenar con el teclado
- Una frase se puede grabar diciéndola una vez en un campo de comando de voz
- El dictado funciona en campos de texto sin formato, con deshacer y sin dictado en campos de contraseña
- La ayuda de atajos muestra los Comandos de voz actuales mientras el Dictado está activo

### Changed
- El Editor de libro y el editor de notas tienen una barra de título a todo el ancho
- Las tarjetas de Libro y Nota ya no se elevan al pasar el puntero
- Maibuk requiere ahora Android 8.0 o posterior
- En la aplicación web, Maibuk solo puede acceder a la Biblioteca del autor
- Los ajustes de dictado usan un único grupo de pestañas por idioma y un selector de idioma compacto

### Fixed
- Cargar un Archivo de base de datos, importar y restaurar una Copia de seguridad terminan por completo o dejan la Biblioteca sin cambios
- Una apertura fallida de la Biblioteca muestra un error y Reintentar, no una Biblioteca vacía, y eliminar en escritorio ya no borra elementos que debía conservar
- La Posición de lectura se mantiene mientras un Capítulo recién abierto carga sus imágenes
- El interlineado también ajusta el espaciado de las listas y de los párrafos tras Intro
- Los enlaces a encabezados de Notas se desplazan a su destino, y se avisa de los destinos ausentes
- El botón Exportar tiene sus colores correctos en modo oscuro
- Una exportación en curso no se puede cerrar hasta que el archivo esté listo
- Los lectores de pantalla siguen oyendo mensajes de estado mientras un diálogo está abierto
- El español «pulsar tap» se interpreta como la tecla Tab
- La Barra de dictado aparece en la página Efímera
- Escape detiene el dictado en el Editor de libro
- Los Libros y Notas nuevos usan el idioma de la aplicación o el idioma del Libro
- El foco vuelve con más fiabilidad y Intro activa el botón correcto en diálogos, menús, barras de herramientas y formularios

## [0.9.0] - 2026-09-25

### Added
- Un Tutorial guiado te recorre Maibuk con contenido de ejemplo; puedes volver a iniciarlo desde Ajustes o con el teclado
- Selecciona varias Copias de seguridad a la vez y elimínalas juntas, con confirmación y un aviso si alguna falla
- Las Notas, los Capítulos, las tarjetas de la galería de Notas y los elementos del Lienzo tienen menús de elemento que se abren por toque, clic derecho o el botón ⋯
- Conecta elementos de un Lienzo con el teclado o el toque, con un selector del destino
- Un botón sale del Modo enfocado en pantallas táctiles, y el botón Atrás de Android también funciona

### Changed
- El campo Carpeta de copias muestra la carpeta que usa Maibuk; Intro o salir del campo la guarda, Escape la deshace y el selector se abre ahí
- Una carpeta de copias personalizada necesita tu confirmación; Maibuk conserva esa elección a salvo y acepta solo rutas completas
- La columna Fecha de las copias sigue el idioma de la aplicación y muestra la hora en el formato de ese idioma
- El desplegable de estado del Libro se abre desde la píldora de estado, no desde un botón que solo aparecía al pasar el puntero
- En pantallas táctiles, arrastrar una Nota o un Capítulo empieza en el agarre; una pulsación larga en la fila abre su menú de elemento
- Eliminar una Nota pide confirmación antes de quitarla
- Añadir separador debajo es ahora un botón siempre visible en los ajustes de la barra de herramientas
- Las acciones al pasar el puntero siguen como están en escritorio; los controles táctiles aparecen solo en pantallas táctiles

### Fixed
- Una carpeta de copias personalizada sigue funcionando después de reiniciar Maibuk
- Los menús de elemento se abren sobre la Nota o el Capítulo correcto y pasan al siguiente elemento con un segundo clic derecho
- Los dibujos guardados del Lienzo vuelven a aparecer en lugar de mostrarse en blanco
- La barra de herramientas del editor se desplaza solo cuando sus botones se quedan sin espacio
- Recargar una ruta anidada ya no abre una pantalla en blanco
- Una tarjeta del Tutorial coloca el cursor en Siguiente, así que Intro o Espacio avanzan al paso siguiente

## [0.8.1] - 2026-09-16

### Changed
- Sin cambios visibles en esta versión

## [0.8.0] - 2026-09-16

### Added
- Los Lienzos se sincronizan como elementos propios, con su alcance y una revisión antes de eliminar
- Un diálogo de ayuda lista los atajos que funcionan en la pantalla en la que estás, agrupados por área

### Changed
- Una sincronización manual empieza con el alcance del editor en el que estás
- La hora de Última edición de un Libro cambia solo cuando cambia su texto o su título, no al fijarlo o reordenarlo
- Las etiquetas en inglés y en español usan ahora las mismas palabras en toda Maibuk

### Fixed
- En Android, puedes borrar al principio de un elemento de Lista de Tareas con el teclado en pantalla
- Salir de una Nota o un Libro guarda lo que escribiste, reintenta los guardados fallidos y muestra «No guardado» en lugar de perder el cambio
- Las Copias de seguridad incluyen Lienzos, y una Restauración solo los reemplaza cuando la copia los contiene
- Los avisos de Reinicio, Restauración y fallo de restauración describen ahora qué se conserva, se reemplaza o se puede recuperar

## [0.7.1] - 2026-09-14

### Added
- El registro de sincronización muestra ahora las escrituras rechazadas

### Fixed
- La sincronización ya no vuelve a crear Notas ni Libros que eliminaste en otro dispositivo

## [0.7.0] - 2026-09-12

### Added
- Sincronizar automáticamente está activado por defecto y se ejecuta al iniciar y 30 segundos después de que dejes de editar, cuando tienes sesión iniciada y conexión

### Changed
- La sincronización aplica por su cuenta los cambios de un solo lado y solo pregunta cuando cambiaron ambos lados
- Sincronizar automáticamente deja los Conflictos aparte y continúa con las eliminaciones pendientes de revisión
- Abrir un Libro ya no cuenta como una edición para la sincronización

### Fixed
- Tu sesión de sincronización sigue activa mientras Maibuk se ejecuta y se actualiza al reconectar, en lugar de pedirte que inicies sesión de nuevo
- Tras recibir cambios, el Libro, el Capítulo o la Nota abiertos se actualizan en su sitio en lugar de mostrar texto antiguo o volver a abrir el editor

## [0.6.2] - 2026-09-12

### Fixed
- La insignia de guardado se mantiene al guardar de nuevo antes de que termine el reinicio anterior

## [0.6.1] - 2026-09-12

### Fixed
- Un reinicio pendiente del Estado de guardado ya no cambia un editor que ya cerraste

## [0.6.0] - 2026-09-12

### Changed
- Versión de mantenimiento sin nuevas funciones

## [0.5.3] - 2026-09-12

### Changed
- Escribir sigue siendo rápido en Capítulos largos

## [0.5.2] - 2026-09-07

### Fixed
- La aplicación de Android ahora se cierra limpiamente al salir
- Las Copias de seguridad al cerrar Maibuk se hacen con al menos seis horas de diferencia
- La Copia de seguridad diaria ya no retrasa el inicio ni hace una copia extra de tu biblioteca
- Maibuk ya no falla al iniciar ni se cierra al pulsar el botón Atrás

## [0.5.1] - 2026-09-07

### Added
- Los enlaces que abren Maibuk funcionan ahora desde otras aplicaciones y el navegador

### Fixed
- La sincronización en el móvil sigue respondedora y trata una edición cada vez

## [0.5.0] - 2026-08-13

### Added
- Maibuk funciona ahora en Android, con diseños que se ajustan a la pantalla, un botón Atrás y compatibilidad con archivos e imágenes
- Los Libros pueden Archivarse, un cuarto estado que puedes filtrar en la galería
- Los filtros y la búsqueda de la galería de Notas, Lienzos y Libros se conservan entre visitas
- Un filtro de Notas puede excluir las Notas que tienen ciertas Etiquetas
- Los colores de texto y fondo del Lienzo tienen predefinidos accesibles comprobados por contraste, además de tus propios colores
- Los nodos de texto del Lienzo son más grandes y se seleccionan al añadirlos

### Changed
- Las tarjetas de Libro usan ahora un desplegable de estado: fija Borrador, En progreso, Completado o Archivado desde la galería
- Los ajustes y las pistas de atajos exclusivos de escritorio se ocultan en el móvil
- Las maquetaciones móviles se ajustan mejor a la pantalla, incluidos los editores a página completa y las barras inferiores

### Fixed
- En Android, la barra del sistema ya no cubre contenido ni duplica el desplazamiento o las acciones de Atrás
- El panel de filtros de Notas cabe en pantallas estrechas, con su botón junto al cuadro de búsqueda
- En Android, pegar imágenes, redimensionar con el toque y los botones de la barra del Lienzo funcionan mejor

## [0.4.20] - 2026-07-18

### Added
- Suelta archivos Markdown en Maibuk para crear Notas y Capítulos, con una marca que muestra dónde se insertan
- Un botón de justificar en la barra del editor alinea el texto; Ctrl+Mayús+J hace lo mismo

### Fixed
- Los títulos largos de Capítulo ya no se salen de la página ni ocultan sus botones de acción
- El editor ya no muestra dos marcas al soltar un archivo
- Reordenar Capítulos arrastrando funciona después de vaciar la lista
- Los botones de acción del Capítulo ya no encogen los títulos al aparecer sobre ellos

## [0.4.19] - 2026-07-17

### Added
- Puedes activar el cierre automático de corchetes y comillas al escribir
- Al escribir dos puntos se sugieren emojis que puedes insertar
- Un diálogo de Símbolos (Ctrl+Mayús+O) busca e inserta caracteres y emojis, con tus elecciones recientes
- Busca una palabra con Ctrl+Mayús+D; Maibuk pregunta cuál buscar si no hay ninguna seleccionada

### Fixed
- Eliminar un Lienzo pide confirmación dentro de Maibuk en lugar de en una ventana del navegador
- La ayuda de atajos de la barra del editor lista los atajos realmente disponibles

## [0.4.18] - 2026-07-16

### Added
- El Ephemeral es un espacio de escritura que no se guarda; ábrelo desde la navegación o con `g e`, y vacíalo o conviértelo en Nota

### Fixed
- El cursor ya no salta cuando un guardado devuelve texto anterior mientras escribes

## [0.4.17] - 2026-07-15

### Added
- Puedes acceder a diálogos, menús, paneles laterales y controles del editor solo con el teclado
- Puedes transformar el texto en espejo, invertido, al revés o leetspeak sin perder el formato

### Changed
- Los controles de toda Maibuk son más accesibles y se comportan de forma más coherente

### Fixed
- Escribir después de código en línea sale del estilo de código sin añadir un espacio extra
- Convertir varias líneas en bloque de código crea un solo bloque, no uno por línea
- El cursor se queda donde estaba cuando un guardado añade enlaces de encabezado al texto
- Se eliminó una sombra no deseada en el borde de la página
- Un solo clic basta para navegar por la barra lateral
- El esquema del Capítulo aparece justo debajo del Capítulo activo y se recorre con las flechas
- Los lectores de pantalla anuncian los controles correctamente y el foco sigue al control que usas

## [0.4.16] - 2026-07-12

### Added
- Las descripciones de la barra muestran el atajo y la sintaxis Markdown de cada botón de formato

### Changed
- Organiza la barra del editor a tu gusto: reordena grupos arrastrando o con el teclado, elige qué controles mostrar y deja que se contraiga en pantallas estrechas

## [0.4.15] - 2026-07-06

### Added
- Las descripciones del editor, el Lienzo, las Notas y los Ajustes muestran los atajos como fichas de tecla
- En escritorio, Maibuk vuelve a abrirse con el tamaño y la posición de ventana que dejaste
- El icono de la bandeja muestra cuándo hay una sincronización en curso

### Changed
- La ayuda de atajos muestra fichas de tecla, igual que las descripciones

### Fixed
- Los atajos de dos teclas se muestran como dos fichas juntas, sin una flecha entre ellas

## [0.4.14] - 2026-06-28

### Added
- Un botón de ayuda en la barra del editor lista los atajos que funcionan en la pantalla actual
- Un Lienzo te ofrece una superficie infinita para texto, dibujo a mano alzada, conexiones y herramientas que puedes plegar
- El margen de página controla el ancho del área de escritura, con tamaños predefinidos y personalizados
- Elige un idioma para un bloque de código para colorear su sintaxis; sin idioma, el código queda sin color

### Changed
- Las fichas de etiqueta usan colores y bordes suaves para distinguir mejor las etiquetas

## [0.4.13] - 2026-06-24

### Added
- Elige el idioma del corrector ortográfico para el Capítulo o la Nota que editas
- La galería de Notas tiene un menú de orden por fecha o título y recuerda tu elección
- Ajusta el ancho del área de texto con predefinidos o un control deslizante, con bordes laterales a juego
- Selecciona texto en la vista de código para crear una regla de Limpieza al pegar

### Changed
- La hora de Última edición de una Nota cambia con su texto, no al etiquetarla o fijarla
- Las reglas de Limpieza al pegar usan un cuadro que crece al escribir, sin una vista previa que pudiera desbordarse

## [0.4.12] - 2026-06-22

### Added
- Los bloques de código del editor muestran ahora la sintaxis con colores
- Las Notas tienen una nueva maquetación

### Changed
- Pegar y escribir Markdown en el editor funciona mejor

### Fixed
- El ciclo de temas sigue ahora la preferencia de claro u oscuro del dispositivo

> Las versiones anteriores están en la página de [GitHub Releases](https://github.com/M4ss1ck/maibuk/releases).
