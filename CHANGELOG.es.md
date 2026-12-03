# Registro de cambios

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
y este proyecto sigue el [Versionado Semántico](https://semver.org/spec/v2.0.0.html).

## [0.27.4] - 2026-12-03

### Added
- Tamaño del archivo y tiempo restante estimado en las filas de la estantería
- La API de complementos 0.1.21 informa la entrega desde `keys.claimVolume`

### Changed
- Los resúmenes del menú de documentos ahora muestran autor, formato, tamaño del archivo, barra de progreso y tiempo restante
- Los PDF con árboles de páginas planos ahora se cargan en bloques de 64 KB, lo que reduce la lectura de datos y mejora los tiempos de apertura

### Fixed
- Las tarjetas de referencia de texto en el lienzo crecen para mostrar líneas completas en lugar de comprimir los títulos y las vistas previas
- Los elementos emergentes y menús de diseño ancho se cierran al pulsar fuera de ellos, incluidos los menús de la estantería y los menús Más de lectura
- El selector de Zona táctil de Android muestra la nota sobre las teclas de volumen
- El conmutador del panel lateral ahora se etiqueta como Contenido, Marcadores y Resaltados en inglés y español
- Quitar de la estantería ahora indica el tiempo de lectura del documento
- La aplicación se monta solo en la ubicación restaurada durante el inicio

## [0.27.3] - 2026-11-30

### Fixed
- Mantener las barras de lectura mostradas al pasar el cursor visibles hasta que se descarten con Escape, M, Enter o un clic central
- Mostrar un icono de enlace externo en el botón de Página de descarga
- Mantener la celda Finalizado de la tabla Por documento como celda de tabla para que su borde se alinee con la fila

## [0.27.2] - 2026-11-30

### Fixed
- Corregir los paneles del lector, la barra de búsqueda y la tarjeta de contraseña que usaban la tinta del tema Maibuk en lugar de la tinta del tema de lectura
- Corregir la cinta de marcador de página, los mensajes de carga/error y los puntos de nota de resaltado de PDF para que usen los colores de tema correctos

## [0.27.1] - 2026-11-30

### Fixed
- Las barras y menús del lector ahora usan los colores del tema de Maibuk en lugar del Tema de lectura, y solo la barra de estado, el menú de selección y Buscar palabra siguen el Tema de lectura

## [0.27.0] - 2026-11-30

### Added
- Estantería para explorar la biblioteca en vista de cuadrícula, lista o compacta, con ordenación, filtros, búsqueda y una vista recordada
- Colecciones para agrupar Documentos, con un riel, un selector, diálogos y arrastrar y soltar
- Importación en segundo plano de archivos o de una carpeta, con una tarjeta de progreso, un reporte y portadas generadas después
- Gestión de colisiones al importar con Mantener ambos, Reemplazar y Omitir, además de una opción para colocar una importación de carpeta en una Colección
- Vista de lectura sin distracciones con solo la página y una barra de estado, y barras de lectura al tocar el centro, M o Enter
- Diseños de zonas táctiles y deslizamientos para pasar página, con un selector que previsualiza el diseño
- Temas de lectura (Claro, Sepia, Oscuro, Negro) y un Modo tinta electrónica
- Ajustes de texto para tamaño, interlineado, márgenes, alineación, división de palabras y espaciado entre párrafos, aplicados a todos los Documentos o a uno solo
- Selección de fuentes de la editorial, integradas, del sistema e importadas
- Estilo personalizado para aplicar tu propio CSS a un Documento, con las reglas no seguras eliminadas y notificadas por línea
- Vista de código que muestra una sección tal como está en el archivo o tal como se muestra, con copia al portapapeles
- Marcadores y un panel lateral, que se abren con B, Shift+B o T
- Resaltados con notas, un menú de selección y almacenamiento por Documento
- Resaltados en PDF que tengan una capa de texto
- Lista de resaltados con Enviar a Nota y Exportar Markdown
- Buscar la palabra seleccionada, mostrando una definición y un enlace a Wiktionary
- Pestaña Estadísticas y estadísticas de lectura por Documento, incluida la velocidad de lectura en palabras por minuto
- Sesiones de lectura y estimaciones de tiempo restante en la barra de estado
- Cambio de página con las teclas de volumen en Android
- Notificaciones persistentes con un botón de cierre y una acción de navegación
- Adiciones a la API de complementos para seleccionar carpetas y varios archivos, buscar palabras, consultar la apariencia y reclamar las teclas de volumen

### Changed
- Los controles de lectura ahora están en Más opciones de lectura, y la barra de herramientas del Lector se reemplaza por barras de lectura superior e inferior
- La pantalla completa ahora también oculta las barras del sistema de Android
- Los complementos de Android se ejecutan en el Worker nativo del entorno aislado

### Fixed
- Hacer clic o tocar una fila de la Estantería ahora abre su Documento, al igual que Enter
- Una actualización de un complemento integrado interrumpida por el cierre de la aplicación ya no deja el complemento atascado en revisión
- Enter y Espacio ahora abren la entrada enfocada del Índice
- Los atajos del Lector vuelven a funcionar después de cerrar Buscar u otra superficie
- El menú de selección se abre debajo de la barra de búsqueda en lugar de cubrirla
- Las filas de marcadores y los chips y botones de resaltado son legibles en el tema oscuro
- Buscar en el Documento responde a Ctrl/Cmd+F, y la búsqueda de la Estantería sigue los Atajos personalizados
- Pulsar Escape en una búsqueda sin coincidencias devuelve el foco a la fila de la Estantería
- Las tarjetas de la cuadrícula de la Estantería en tamaños Pequeño y Grande muestran su insignia, título y metadatos en su sitio
- Una segunda copia de un archivo en una misma importación ahora reporta el mismo resultado que la primera
- El título de un PDF se obtiene de su diccionario Info en lugar de un elemento del esquema
- Se puede acceder a los Detalles del reporte de importación con Tab, y las hojas ya no quedan cubiertas por la tarjeta de importación
- El selector de archivos de Android ya no oculta los archivos CBZ
- La aplicación ya no muestra una pantalla en blanco después de que el renderizador de WebView falle en segundo plano
- Los complementos ya no se marcan como que no responden cuando la propia aplicación estaba ocupada

## [0.26.2] - 2026-11-22

### Fixed
- Evitar los errores «El lector no responde» al abrir EPUB con muchas imágenes en dispositivos de tinta electrónica lentos
- Omitir la tecla Intro mientras una composición de IME sigue en curso en los campos de texto
- Mantener en funcionamiento la navegación con las teclas de flecha y la selección de texto con el ratón en los campos de cambio de nombre de las listas de Capítulos y Notas

## [0.26.1] - 2026-11-22

### Fixed
- Ocultar las filas de título redundantes en las páginas de los complementos Echoes, Maps y MCP Server sin dejar de conservar encabezados accesibles
- Mantener los interruptores de activación de complementos y Recordar en forma de píldora en pantallas táctiles con áreas táctiles más grandes sin ampliar la pista del interruptor

## [0.26.0] - 2026-11-22

### Added
- Modo tinta electrónica con paleta de escala de grises, superficies planas, código monocromático, indicaciones no cromáticas, un interruptor en La aplicación, un conmutador de Comando y un paso del tutorial de Apariencia
- Compatibilidad con Android para complementos de Frame, incluido el Reloj integrado
- Compatibilidad con movimiento reducido en toda la aplicación que sigue en tiempo real la preferencia del sistema operativo y desactiva animaciones, transiciones y desplazamiento suave

### Changed
- Los estados de sincronización se distinguen por icono y también por color
- Los complementos de Frame pueden leer la preferencia de movimiento actual mediante `--maibuk-motion`

### Fixed
- Mapas y Lector funcionan en Android con transferencia fiable de datos binarios, guardado de archivos, carga de PDF, PDF protegidos con contraseña y manejo de concesiones de archivos
- El Lector muestra los fallos de carga de PDF y mantiene la posibilidad de abrir los documentos que agotaron el tiempo de espera después del plazo de inactividad
- Los complementos de colección miden correctamente la altura disponible en cuerpos de página estirados y con hermanos fuera del flujo
- Los controles de añadir separador de la barra de herramientas se ocultan mientras se arrastra una fila
- El interruptor de tinta electrónica y los conmutadores presionados se muestran correctamente

## [0.25.0] - 2026-11-21

### Added
- Complemento Reloj con Temporizador, Pomodoro, Cronómetro y Alarmas
- Ciclos Pomodoro con alertas, comandos, un botón de alternancia, recuento diario y un diálogo de ajustes con restablecimiento a los valores predeterminados
- Cronómetro con registro de vueltas que se conserva entre reinicios
- Alarmas con repetición por día de la semana, programación segura ante el horario de verano, un aviso emergente al iniciar por alarma perdida y confirmación de eliminación
- Ajuste de reloj de 24 horas por dispositivo, activado de forma predeterminada, en la pestaña Alarmas y en el editor de alarmas
- Notificaciones del sistema de complementos con entrega inmediata y programada, control de permisos y comportamiento de abrir al hacer clic
- Alarmas exactas de Android para las notificaciones del sistema programadas

### Changed
- Se rediseñó la página del Reloj como un Marco de página completa con tema, con mejoras en la navegación por teclado, el manejo del foco, el escalado de fuente y el diseño para teléfono
- El Reloj ahora se abre en Pomodoro y recuerda la última pestaña seleccionada por dispositivo
- El editor de alarmas valida los rangos de horas y minutos, enfoca el primer campo no válido y mantiene abierto Guardar hasta que se corrija
- Las horas de la próxima alarma omiten las unidades cero, como «en 2 h»
- Las sombras de los diálogos son más claras en los diálogos de Alarmas, confirmación de eliminación y ajustes de Pomodoro
- Las barras de desplazamiento del Marco del Reloj siguen el tema de la aplicación, incluida la representación del tema oscuro de WebKitGTK
- Las notificaciones del sistema programadas se cancelan cuando un complemento se desactiva, se elimina o pierde permisos
- Las colas de notificaciones del sistema se limitan a 20 pendientes por complemento, y los horarios en cola que ya pasaron se muestran inmediatamente

### Fixed
- Las pulsaciones en notificaciones de Android, incluidos los inicios en frío, abren el complemento correcto
- La denegación de permisos de notificación y las colisiones de ID de notificación entre complementos se gestionan correctamente
- Las alertas de fase de Pomodoro se activan al final de la fase, y el recuento diario se restablece a medianoche local
- El cronómetro no registra vueltas negativas cuando el reloj retrocede
- El Marco del Reloj mantiene las teclas de flecha dentro de los campos y restaura el foco del editor de alarmas tras hacer clic en el fondo
- Se rechazan las duraciones del temporizador superiores a 99:59:59

## [0.24.1] - 2026-11-20

### Changed
- Mejorar el rendimiento de representación del Editor de atajos almacenando en caché las frases de voz predeterminadas por idioma

### Fixed
- Evitar que el foco se introduzca en un panel de capítulos móvil cerrado cuando se descarta durante la apertura
- Mantener el comportamiento correcto del foco al moverse entre la ventana de la aplicación y los iframes de complementos
- Mantener el foco en los campos de complementos que reciben el foco mientras se cierra un popover de IU remota

## [0.24.0] - 2026-11-19

### Added
- Añadir un selector de Referencias de lienzo con pestañas para Notas, Libros, Capítulos, Lienzos, Mapas, Documentos y fuentes de complementos, incluidos los estados faltantes para Mapas eliminados y Documentos quitados de la Estantería
- Añadir tarjetas de Referencia de lienzo para Libros, Capítulos, Lienzos, Mapas, Documentos y Notas, con estados Presente, Faltante, No disponible y sin resolver
- Añadir fuentes de Referencias de lienzo de complementos y una tarjeta Genérica con icono de la fuente, título, subtítulo y acción Abrir
- Añadir imágenes de vista previa de fuentes de Referencias de lienzo de complementos, incluidas vistas previas de Mapas y portadas de Documentos, con diseños horizontal y vertical
- Añadir navegación Volver a {opener} para páginas de complementos, Mapas, páginas de Lectura, Libros, Capítulos y Lienzos abiertos desde un Lienzo
- Añadir API de complementos para fuentes de Referencias de lienzo y destinos de retorno, incluidos navigation.return, navigation.returnTargetChanged y el comando pluginPage.back

### Changed
- Renombrar las referencias de notas de Lienzo a referencias genéricas y migrar los nodos noteRef existentes, los atajos personalizados y los comandos de voz a Añadir referencia
- Resolver las Referencias de lienzo en memoria para que los complementos deshabilitados muestren referencias no disponibles sin modificar los documentos de Lienzo, y volver a resolverlas cuando se vuelvan a habilitar
- Usar los controles Volver propios de las páginas de Mapas y Lectura para regresar al Lienzo que las abrió después de guardar
- Mantener visibles los puertos de conexión de las Referencias de lienzo y permitir arrastrar las imágenes de portada de los Libros junto con sus tarjetas

### Fixed
- Guardar el Lienzo actual antes de cargar otro al navegar entre Referencias de lienzo, evitando ediciones perdidas y cargas obsoletas de Lienzo
- Conservar los enlaces profundos de Capítulo hasta que se carguen los Capítulos del Libro de destino
- Mantener las etiquetas de las Referencias de lienzo cuando cambia un destino y deshabilitar Abrir para referencias faltantes o no disponibles
- Volver a consultar las Referencias de lienzo cuando se vuelve a habilitar un complemento y evitar que persistan respuestas Presente obsoletas
- Considerar fallidas las Referencias de lienzo de Documentos solo cuando falle la lectura de la Estantería, en lugar de marcarlas como Faltantes
- Evitar que las lecturas fallidas de referencias de Notas o de complementos y las aperturas fallidas marquen todas las referencias como Faltantes, y permitir reintentos

## [0.23.1] - 2026-11-18

### Added
- Los documentos se pueden abrir soltando archivos sobre el Estante o un Documento abierto
- Los complementos pueden recibir archivos soltados en su página mediante el evento `files.dropped` en web y escritorio
- Los permisos de archivo para archivos soltados se limitan a las rutas de la última operación de soltar del sistema operativo

### Fixed
- Una posición de lectura guardada permanece con su Documento al cambiar entre Documentos
- Los bordes de la tabla permanecen visibles en las filas al pasar el cursor
- Las operaciones de soltar archivos del escritorio en diálogos sobre páginas de complementos ya no llegan al complemento

## [0.23.0] - 2026-11-16

### Added
- Colocar imágenes en un Canvas desde la barra de herramientas o con el atajo I
- Añadir, reemplazar y editar el texto alternativo de las imágenes de Canvas en un cuadro de diálogo dedicado
- Soltar archivos de imagen sobre un Canvas para colocar imágenes de Canvas
- Pegar imágenes en un Canvas o en un capítulo desde el portapapeles, incluidas las imágenes copiadas desde administradores de archivos de escritorio
- Personalizar las conexiones de Canvas con colores predefinidos, cuatro grosores y estilos de línea sólida, discontinua o punteada
- Restablecer los colores de las conexiones al valor predeterminado del tema con vista previa en vivo y un paso de deshacer por cada confirmación
- Usar frases de voz para los comandos de imágenes de Canvas

### Changed
- Mostrar etiquetas para Exportar, Diseñar portada y Ajustes del libro en las barras de título anchas del editor de libros
- Las exportaciones a EPUB y PDF conservan la alineación y el ancho de las imágenes
- Las imágenes nuevas se alinean a la izquierda de forma predeterminada, mientras que las imágenes guardadas conservan su alineación almacenada
- Los controles de ancho para imágenes sin tamaño parten de su ancho dibujado y permanecen desactivados hasta que la imagen se carga
- Las barras de herramientas de las imágenes se anclan al lado de la imagen y ajustan su tamaño a su contenido
- Las conexiones seleccionadas muestran un halo para que su color siga siendo visible
- Las puntas de flecha de las conexiones y el espaciado de los guiones se escalan con el grosor de la línea

### Fixed
- Las imágenes pegadas conservan su propio ancho en lugar de llenar la página
- El redimensionamiento arrastrando desde las esquinas ya no duplica el movimiento de las imágenes alineadas a la izquierda o a la derecha
- Los nodos de texto de Canvas conservan las imágenes pegadas en ellos
- Los nodos de texto de Canvas en reposo dibujan las imágenes al mismo tamaño que el editor
- Un pegado que comienza en un nodo de texto nunca se convierte en una imagen de Canvas
- Un pegado de imagen fallido muestra un aviso emergente en lugar de producir un rechazo no controlado
- En los nodos de texto de Canvas, la barra de herramientas de selección se aparta mientras hay una imagen seleccionada
- Las puntas de flecha sin color y las conexiones seleccionadas conservan el color de línea del tema
- Los bloques de código Markdown ya no ponen en cursiva el texto después de guiones bajos dentro de una palabra
- Reemplazar una imagen de Canvas conserva su texto alternativo

## [0.22.2] - 2026-11-15

### Fixed
- Limpiar los avisos obsoletos de actualización de complementos después de reemplazar, mantener, revisar o eliminar un complemento en Ajustes
- Cargar imágenes y audio de pronunciación en el cuadro de diálogo Diccionario resolviendo las URL de medios relativas al protocolo mediante HTTPS

## [0.22.1] - 2026-11-14

### Added
- Las nuevas etiquetas de mapa usan la fuente seleccionada por última vez para ese mapa, recurriendo a IM Fell English cuando esa fuente no está disponible sin borrar la elección del mapa

### Fixed
- Los elementos del mapa se recortan a la página en el editor para que el contenido fuera de la página coincida con las exportaciones
- Los nuevos elementos de mapa, texto, rellenos y trazos de dibujo ya no comienzan completamente fuera de la página
- Los elementos del mapa colocados con el teclado se ajustan al punto de página más cercano cuando la vista se desplaza fuera de la página
- Las colecciones de UI de plugins con contenedores desplazables con borde y altura automática ya no crecen 1px en cada medición

## [0.22.0] - 2026-11-14

### Added
- Añadir un plugin de Mapas integrado con una lista de Mapas, vistas previas, filtros de Libros, acciones de crear/renombrar/eliminar, un estado vacío y una entrada en el menú de elemento de Libro
- Añadir un editor de Mapas a página completa con herramientas, deshacer/rehacer, guardado automático, zoom y desplazamiento, una lista de Elementos, Propiedades y atajos de teclado
- Añadir Líneas de mapa con estilos de línea, herramientas Lápiz y Borrador, Rugosificar, borrar/dividir y arrastrar para mover
- Añadir herramientas de forma Elipse, Rectángulo y Polígono con geometría editable
- Añadir Rellenos con cubo y Rellenos de área con Borde suave, textura, dispersión y seguimiento de caras en vivo
- Añadir Sellos y una cuadrícula de Insertar imagen, incluidas barras de escala, recoloración y subidas para Sellos personalizados, Rellenos personalizados e Imágenes de mapa
- Añadir Etiquetas de mapa con fuentes incluidas, manijas de curvatura, diseño automático o de ancho fijo y edición de texto en el mapa
- Añadir manijas de transformación y gestos con dos dedos para mover, redimensionar y girar elementos del mapa
- Añadir Estilos de mapa con sobrescrituras de color por elemento y muestras de Estilo
- Añadir Plantillas de mapa con un selector Iniciar desde, incluida una plantilla de Cuba
- Añadir exportación a PNG y SVG y colocación de Mapas en Capítulos o Notas
- Añadir una herramienta Mano para desplazar, un diseño de editor de escritorio flotante y un diseño estrecho adaptable
- Añadir componentes de interfaz de usuario de control deslizante y selector de color para plugins y guardado de archivos de plugins en escritorio, web y Android

### Changed
- Abrir Mapas al hacer clic en sus tarjetas, con un icono de abrir al pasar el cursor que reemplaza el botón Abrir independiente
- Iniciar las nuevas Etiquetas de mapa vacías con un marcador de posición en cursiva localizado en lugar del texto de indicación almacenado
- Colocar Propiedades encima de los controles de zoom, hacer que se desplace internamente y minimizarlo a un único botón de restaurar
- Mostrar las filas de Capas con el nombre encima del tipo, con un alternador de ojo y un menú de Más acciones
- Borrar la selección actual al cambiar de Seleccionar a cualquier otra herramienta
- Cambiar el atajo de Libros a G B
- Actualizar el desplazamiento del mapa para mover la vista inmediatamente y confirmar la posición final al soltar

### Fixed
- Escribir en una Etiqueta de mapa al teclear inmediatamente después de colocarla, y editarla con doble clic
- Evitar que los marcadores de posición de las Etiquetas de mapa y los contornos de selección multilínea recorten o crucen el texto
- Alinear las manijas de transformación de las Etiquetas de mapa con la línea base de la etiqueta
- Rellenar los mosaicos de Sellos en todas sus columnas de cuadrícula en la aplicación de escritorio para Linux
- Mostrar las manijas de transformación en todos los niveles de zoom con un comportamiento consistente de caja pequeña y relación de aspecto
- Rechazar el Cubo en Rellenos bloqueados
- Dirigir los atajos de teclado de Marco y las teclas de flecha de Interruptor a los Comandos de la página
- Evitar que el siguiente toque se convierta en un desplazamiento después de que un dedo salga del Marco del mapa
- Conservar los Filtros de Libros y el foco del diálogo de renombrar/eliminar correctamente
- Ajustar las Plantillas de mapa de geografía real a la página y hacer que las rosas de los vientos sigan los colores del Estilo de mapa

## [0.21.0] - 2026-11-06

### Added
- Añadir atajos del editor y comandos de la Paleta de comandos a los nodos de texto del lienzo y a Nota rápida, incluidos Buscar y Reemplazar, Insertar enlace, imágenes, notas al pie, símbolos, Buscar palabra, reglas horizontales, sangría de primera línea, quitar formato, Corrector ortográfico, descarga de diccionario y color de texto
- Añadir Color de texto, Fuente, Altura de línea y alineación como controles disponibles en la barra de herramientas de selección
- Añadir menús contextuales del editor, diálogos de enlace y acciones de enlace a los nodos de texto del lienzo, con compatibilidad de pulsación larga para pantallas táctiles
- Añadir acceso por teclado a los menús de nodo de los nodos de texto mediante Shift+F10 y navegación por la burbuja de formato mediante Alt+F10, las flechas y Escape

### Changed
- Hacer que los atajos del editor y los comandos de la Paleta de comandos se dirijan al último editor enfocado
- Mantener los nodos de texto del lienzo en modo de edición mientras la barra de búsqueda o un diálogo estén abiertos
- Acoplar la barra de búsqueda de Nota rápida en la parte superior del editor y darle una línea dedicada en los paneles laterales estrechos
- Colocar la barra de búsqueda del lienzo encima del lienzo y fuera de la columna de Herramientas
- Permitir que la barra de herramientas de selección del editor se desplace horizontalmente cuando los controles superen su ancho
- Hacer que los campos Fuente y Altura de línea de la barra de herramientas solo se confirmen con Enter o al seleccionar de la lista, y mantener predecible el foco del teclado

### Fixed
- Evitar que los enlaces de los nodos de texto en reposo capturen Tab
- Conservar las selecciones hechas inmediatamente después de abrir un nodo de texto, incluidas las selecciones con Inicio y Mayús+flecha
- Hacer que los comandos Conectar y Eliminar de los nodos del lienzo funcionen desde un nodo enfocado y hacer que un nodo de texto abierto sea el editor activo para los comandos de la Paleta de comandos
- Evitar que Escape en la barra de búsqueda también cierre el panel lateral del libro
- Evitar que los campos Tamaño, Fuente y Altura de línea de la barra de herramientas del editor vuelvan a aplicar un valor mantenido al perder el foco, con Escape o con Enter
- Comprobar el contraste de Color de texto, Resaltado y el lápiz del lienzo frente a los colores del tema actual y el fondo del lienzo
- Mantener enfocadas las burbujas de formato de los nodos de texto al pulsar un campo y confirmar el texto al salir de la burbuja hacia el lienzo
- Anclar los menús del editor en el cursor dentro de los nodos de texto y eliminar el enlace duplicado correcto al desvincular
- Evitar los menús contextuales del navegador en el relleno de los nodos de texto y ocultar Inspeccionar y Buscar palabra de los menús de nodos de texto

## [0.20.0] - 2026-11-04

### Added
- La exportación a PDF puede descargar e incrustar fuentes Noto Serif y Noto Serif CJK bajo demanda para texto que las fuentes integradas no pueden representar
- La exportación a PDF advierte antes de producir texto ilegible, sugiere EPUB o Markdown cuando ninguna fuente disponible lo cubre, y ofrece continuar o cancelar
- El Corrector ortográfico puede descargar diccionarios verificados bajo demanda para diez idiomas y los conserva en el dispositivo hasta que se eliminen

### Changed
- El Corrector ortográfico ahora usa Hunspell WASM con un manejo mejorado de palabras compuestas alemanas y neerlandesas
- El Corrector ortográfico informa cuando un idioma no tiene diccionario y omite palabras fuera del sistema de escritura del diccionario
- El recuento de palabras trata cada letra Han o kana como una palabra, mientras que los recuentos en inglés y español no cambian; las Métricas anteriores no se modifican y los recuentos de Capítulos almacenados se actualizan en el próximo guardado
- La búsqueda de palabras completas tiene en cuenta Unicode para letras, marcas, números, guiones bajos, Han y kana, mientras que el modo Regex conserva su límite ASCII anterior para los patrones que lo necesitan
- El Idioma de escritura conserva etiquetas completas de idioma del contenido, como pt-BR, para Libros y Notas, independientemente del Idioma de la aplicación
- El Corrector ortográfico, Buscar palabra y Dictado usan la subetiqueta base del idioma del contenido, y Tipografía aplica los estilos de comillas franceses y alemanes a partir de ella
- Los selectores de idioma del Corrector ortográfico y del libro muestran una etiqueta de idioma guardada incluso cuando no está en la lista

### Fixed
- Las exportaciones a PDF ya no imprimen un signo de copyright para los enlaces de retorno de notas finales
- La búsqueda ya no cuenta un rango vacío dentro de caracteres kana o Hangul descompuestos, lo que inflaba los recuentos de coincidencias
- Las Notas conservan su Idioma de escritura cuando se mueven

## [0.19.5] - 2026-11-03

### Added
- Mover los elementos marcados de la Lista de Tareas al principio o al final desde el menú del editor o el botón ⋯ en Notas, Notas del Libro y Efímeros, conservando las posiciones de dictado al reordenar, deshacer y rehacer
- Añadir herramientas de colocación preparadas para Nodos de texto y Referencias de nota en el Lienzo, de modo que tras colocar se vuelva a Seleccionar y se abra el nuevo elemento
- Mantener los nuevos Nodos de texto vacíos fuera del historial y de los guardados hasta que contengan texto

### Fixed
- Aplicar de forma consistente el idioma del corrector ortográfico seleccionado en el Efímero en el editor, la barra de herramientas, los Signos de apertura y el Incrustado, y mantenerlo durante la sesión
- Hacer que las opciones del menú del idioma del corrector ortográfico sean accesibles mediante teclado
- Evitar que el Efímero muestre una página en blanco al abrirse
- Aplicar los bloqueos de desplazamiento de los modales solo cuando sea necesario, evitando restilizados innecesarios del documento y ralentizaciones en Lienzos densos
- Mantener disponible el botón ⋯ de la Lista de Tareas durante los redibujados del editor
- Abrir los menús del editor en la posición del puntero al hacer clic cerca de la parte inferior de la pantalla
- Mostrar retroalimentación de carga de inmediato al abrir una nota desde un Lienzo en lugar de congelarse con notas largas
- Leer solo el inicio del texto de la nota para las vistas previas, a fin de evitar un trabajo de maquetación que crece con la longitud de la nota
- Volver a la galería cuando falla la apertura de una nota, en lugar de mostrar la nota anterior bajo la nueva URL

## [0.19.4] - 2026-11-01

### Fixed
- Restaurar los contornos visibles en tarjetas, diálogos y campos de entrada en el tema oscuro
- Suavizar los bordes del tema oscuro para mejorar el contraste con el fondo
- Alinear los bordes de las tablas, el chip de actualización y los fondos de las insignias de estado con el tema claro
- Hacer que el fondo del chip de actualización oscuro sea opaco para que se lea con claridad sobre el logotipo de Ajustes

## [0.19.3] - 2026-11-01

### Fixed
- Mantener el mensaje de confirmación de eliminación del lienzo dentro de la tarjeta de lienzo de altura fija, evitando que los botones de acción se desborden o se dividan en varias líneas

## [0.19.2] - 2026-11-01

### Added
- Editor visual de Personalizar barra de herramientas con diseños separados para Barra de herramientas y Selección
- Modo de movimiento por teclado para reordenar los botones de la barra de herramientas, con Enter para recoger y soltar, las flechas para mover y Escape para cancelar
- Arrastrar y soltar con el puntero para organizar los botones de la barra de herramientas
- Bandeja para ocultar los botones de la barra de herramientas

### Changed
- La Barra de herramientas de selección ahora mantiene su propio orden de botones, independiente de la barra de herramientas principal
- Las cuadrículas de la barra de herramientas con salto de línea se mueven a Izquierda/Derecha en orden de lectura y Arriba/Abajo por posición

### Fixed
- Al soltar un botón solo se eliminan los separadores que la mudanza deja redundantes, conservando los separadores de borde guardados y los que están junto a botones ocultos
- Escape abandona la vista previa de la disposición antes de cerrar el diálogo Personalizar barra de herramientas

## [0.19.1] - 2026-11-01

### Added
- Los modelos de Dictado Canary y Nemotron en escritorio mediante el motor sherpa-onnx
- Los modelos de Dictado instalados que ya no están en el catálogo ahora aparecen en la lista con una opción Eliminar

### Changed
- Las filas de los modelos de Dictado ahora muestran el nombre del modelo, los idiomas compatibles, una vista previa en vivo y su origen
- Menor uso de memoria en reposo al detener los procesos de sincronización y corrección ortográfica inactivos, descargar de la memoria el modelo de Dictado después de usarlo y reducir los recursos de WebKit y de la base de datos en reposo
- Inicio más rápido y menor tamaño de la aplicación con pantallas que se cargan en la primera visita y una compilación de lanzamiento optimizada
- Apertura más rápida del Editor de Libros al cargar las herramientas de exportación a PDF e imágenes solo cuando se ejecuta una exportación

### Fixed
- Reiniciar ahora trae de vuelta la ventana principal cuando Maibuk se inició al iniciar sesión
- Las sesiones de sincronización guardadas se verifican al iniciar para que la Sincronización automática comience de inmediato en lugar de esperar a que la ventana obtenga el foco o a que transcurra el intervalo de keep-alive

## [0.19.0] - 2026-10-31

### Added
- Uso de recursos opcional en Ajustes > Ventana, que muestra el uso de CPU, RAM y almacenamiento de Maibuk en la bandeja y en Ajustes

### Changed
- El menú de la bandeja ahora está completamente localizado

### Fixed
- Las barras de desplazamiento nativas y los controles siguen el tema oscuro, con un estilo de barra de desplazamiento consistente en todos los contenedores con desplazamiento
- Mayús+Tab ya no atrapa el foco del teclado dentro de un Frame en Firefox
- Uso de recursos solo mide los datos de Maibuk y la Carpeta de copias aprobada
- Uso de recursos ya no muestra valores obsoletos tras un apagado/encendido rápido

## [0.18.0] - 2026-10-30

### Added
- Actualizaciones dentro de la aplicación en Linux y Windows, disponibles desde Novedades y el comando Actualizar Maibuk
- Insignia de actualización con el progreso de descarga, además de un porcentaje junto a la barra de descarga
- Flujo de actualización de Windows que descarga y verifica el instalador, y luego ofrece Reiniciar para actualizar o Más tarde
- Apagado unificado que aplica las ediciones pendientes y espera a las copias de seguridad y la sincronización antes de reiniciar o instalar una actualización

### Changed
- La barra de descarga de actualizaciones usa el estilo ámbar del chip New y respeta la reducción de movimiento
- Las actualizaciones de Windows se instalan en modo pasivo para que el instalador muestre su propio progreso
- Elegir Más tarde mantiene la actualización disponible y cierra Novedades
- Se puede volver a abrir Novedades desde la insignia de actualización durante una descarga

### Fixed
- Los fallos de actualización usan los mensajes de error reales del actualizador y ofrecen una guía más clara para la autenticación cancelada y las instalaciones fallidas
- Reiniciar ahora explica cuándo no se puede guardar la última edición y mantiene disponible la opción de reiniciar
- Reintentar se oculta cuando los fallos de actualización son irrecuperables
- Actualizar Maibuk se oculta de la Paleta de comandos cuando no es posible ninguna actualización
- El porcentaje de descarga permanece visible junto a la barra de progreso en lugar de desplazarse fuera de la vista

## [0.17.0] - 2026-10-29

### Added
- Plugin integrado Reader para PDF, EPUB, MOBI, AZW3, FB2 y CBZ, con estantería de portadas en cuadrícula y permisos de archivo para archivos seleccionados
- Filtro de notas en la barra lateral de la lista de notas
- Desplazamiento continuo para PDF (alternador de barra de herramientas y comando), guardado como pdfLayout
- Lectura a pantalla completa desde la barra de herramientas o F; Escape sale primero de pantalla completa
- Paginación con rueda del ratón en los bordes de página, zoom con Ctrl+rueda, y toques y deslizamientos táctiles para paginar
- Barra de herramientas de iconos con información sobre herramientas y botones de página anterior y siguiente

### Changed
- Los módulos de plugin se planifican en un Worker de un solo uso, liberando memoria de WebAssembly
- El texto fluido sigue el tema en vivo sin colores oscuros incrustados al cargar
- Los plugins bajo demanda pueden omitir el calentamiento mediante la opción de manifiesto warmStart "intent"
- Los marcos pueden solicitar pantalla completa al host

### Fixed
- La vigilancia del directorio de plugins ignoraba los eventos de lectura, corrigiendo un bucle de recarga infinito
- Las páginas PDF se repintan correctamente cuando se muestran de nuevo desde su mapa de bits
- Al relanzar a la página de lectura se reabre el documento abierto
- La paleta mantiene el foco cuando se inicia el último comando
- La coincidencia de búsqueda actual se resalta y se mueve con Siguiente y Anterior
- La liberación de permisos de archivo rechaza permisos desconocidos e informa fallos de escritura; los documentos de 0 bytes ya no leen un rango de longitud cero
- Pulido del popover del filtro de notas: información sobre herramientas, teclado de lista de etiquetas, insignia e iconos de etiqueta
- Foco del filtro de notas tras Limpiar, atajo fuera del editor y Tab cerrando listas de etiquetas

## [0.16.0] - 2026-10-24

### Added
- Búsqueda de la Biblioteca en toda la Biblioteca, con fragmentos, recuentos de resultados y estado de indexación
- Modo comandos en la paleta de comandos, abierto con `>` y Búsqueda de la Biblioteca sin prefijo
- Opciones Coincidir mayúsculas y minúsculas, Palabra completa y Regex dentro del campo de Búsqueda de la Biblioteca
- Abrir un resultado de la Búsqueda de la Biblioteca en su primera coincidencia en Buscar y Reemplazar, o abrir el Canvas de la nota desde su tarjeta
- Un método `library.search` de la API de complementos y una herramienta `search_library` de MCP
- Notas de la versión en todos los idiomas de la aplicación, con el idioma del autor como respaldo para las versiones más recientes

### Changed
- La Biblioteca web funciona con SQLite WASM sobre OPFS para un almacenamiento y una búsqueda más fiables
- La Búsqueda de la Biblioteca y Buscar y Reemplazar ignoran los acentos

### Fixed
- La Biblioteca web carga el WASM de sql.js incluido en lugar de un CDN, lo que evita errores de enlace
- La Biblioteca de tutoriales se abre correctamente cuando se carga el código de exportación a EPUB
- La Biblioteca de escritorio se abre con el índice de búsqueda FTS5 habilitado
- Restablecer todo en el Editor de atajos devuelve el foco al campo de búsqueda
- Arrastrar una nota mientras la lista está ordenada ya no la quita de la barra lateral
- Una consulta de Búsqueda de la Biblioteca introducida durante la reconstrucción del índice se vuelve a ejecutar cuando finaliza la indexación
- Filtrar por Libro en la Búsqueda de la Biblioteca de complementos devuelve páginas exactas

## [0.15.2] - 2026-10-23

### Changed
- La pantalla de inicio usa el tema seleccionado desde el primer fotograma, incluida una instantánea del tema de arranque persistida y un estado de carga localizado
- La ventana de escritorio se abre con el fondo del tema en lugar de blanco

### Fixed
- La ventana principal aparece solo después de cargar su página, con un respaldo, lo que evita un destello blanco en WebKitGTK
- Las vistas incrustadas aplican su propio tema en el primer fotograma y las capturas de entrada obsoletas caducan

## [0.15.1] - 2026-10-22

### Added
- Muestra un marcador de advertencia y el motivo de los Plugins detenidos en la barra lateral, en escritorio y móvil
- Añade un panel de Plugin detenido con el motivo y las acciones Reintentar y Revisar en Ajustes
- Mantiene marcadas para el siguiente inicio las entradas de barra lateral guardadas de Plugins activados que se rechazaron
- Muestra la hora del día de las notas editadas hoy en las filas de la barra lateral, con la fecha de edición completa al pasar el puntero y como descripción de la fila enfocada

### Changed
- Etiqueta los destinos internos del diálogo de enlace como «En Maibuk» en lugar de «En este libro»

### Fixed
- Evita que el foco restaurado de la ventana muestre anillos de foco de teclado tras Alt+Tab, clics en la barra de tareas o al restaurar la ventana con el ratón
- Elimina los dependientes de un Libro o Capítulo junto con él en todas las plataformas, incluidos enlaces, metadatos de EPUB, estilos, metadatos, recursos y capítulos
- Evita que lecturas obsoletas reordenen la Galería de Notas, la Biblioteca y las galerías de Lienzos
- Muestra las entradas de barra lateral de los Plugins activados en el primer fotograma en lugar de esperar a la sincronización de inicio o a las comprobaciones de sesión

## [0.15.0] - 2026-10-22

### Changed
- Las Versiones se guardan como manifiestos sobre contenido compartido, así el texto sin cambios de Capítulo y Portada se guarda una sola vez y se reduce el tamaño de la Biblioteca
- La retención de versiones es única en todos los dispositivos y en el servidor de sincronización: se conservan las 10 Versiones más recientes del último día, la más reciente por día UTC durante 14 días y la más reciente por semana durante 8 semanas, mientras que las Versiones nombradas, previas a una restauración y de Plugin se conservan siempre
- La retención de versiones se aplica antes de recibir cambios durante la sincronización, y las Versiones descartadas se marcan como lápidas
- La actualización del almacenamiento se ejecuta al iniciar tras una Copia de seguridad de protección; descarta huérfanos y convierte filas en línea por lotes; si la Copia de seguridad de protección falla, los datos no se tocan y se avisa al autor
- La actualización del almacenamiento se ejecuta de nuevo tras una Restauración, la carga de un Archivo de Base de Datos, un Reinicio de la biblioteca o al terminar el Tutorial
- Las Copias de seguridad y los Archivos de Base de Datos siguen siendo autónomos en el formato de volcado 2; una fila antigua de Libro completo cargada sobre datos divididos vuelve al modo en línea

### Fixed
- Los Puntos de control depurados ya no reaparecen durante la sincronización

## [0.14.1] - 2026-10-21

### Fixed
- Mantiene los anillos de foco de las filas de la barra lateral totalmente visibles dentro del área desplazable de destinos
- Permite que la navegación por teclado de la barra lateral llegue a destinos fijados como Métricas y Configuración

## [0.14.0] - 2026-10-21

### Added
- Añade el Servidor MCP como plugin integrado con una página dedicada para fragmentos de agente, gestión de claves, conexiones en vivo y un registro de actividad con límite
- Añade herramientas MCP para leer Libros, Capítulos y Notas con filtrado, paginación, extractos, ventanas y opciones de formato
- Añade herramientas MCP para crear, editar, reemplazar, mover y eliminar Capítulos y Notas, además de actualizar los detalles de un Libro
- Añade el modo de solo lectura de MCP y Puntos de control automáticos antes de la primera escritura de una conexión en un Libro
- Añade a la API de Plugins compatibilidad con los campos y escrituras de Libros, Capítulos y Notas, incluido el reordenado de Capítulos, las Etiquetas de Notas y la asignación de Notas a un Libro, y los Puntos de control creados por Plugins
- Añade el permiso serve y el Endpoint de Plugin para los plugins que reciben solicitudes HTTP
- Añade APIs de dirección del Endpoint de Plugin para que los plugins con serve descubran su URL y reaccionen cuando cambia

### Changed
- Mantiene estable el puerto del Endpoint de Plugin entre inicios y solo lo cambia cuando otra aplicación lo ocupa
- Protege las escrituras de plugins y MCP de sobrescribir ediciones más recientes del autor
- Perfecciona el estado de la página del Servidor MCP para la regeneración de claves, las claves ausentes, la duración de las conexiones y las marcas de tiempo de actividad

### Fixed
- Corrige la compatibilidad del Servidor MCP en entornos de sandbox de origen opaco
- Corrige la limpieza del Endpoint de Plugin y el manejo de respuestas para solicitudes abandonadas y respuestas sin cuerpo
- Evita que se depuren los Puntos de control creados por Plugins

## [0.13.2] - 2026-10-20

### Added
- Añade un ajuste de Signos de apertura en español que inserta ¿ y ¡ al escribir preguntas y exclamaciones
- Copia un Símbolo elegido desde el diálogo de Símbolos y accede a las acciones Insertar y Copiar desde su menú de elemento

### Fixed
- Evita que el marcador de posición se muestre detrás de un dictado parcial en un Capítulo o una Nota rápida vacíos

## [0.13.1] - 2026-10-19

### Added
- Muestra la versión de cada Plugin junto a su nombre en Configuración

### Changed
- Virtualiza la lista de Notas, el árbol de Notas, la Galería y la lista de Capítulos para mantener ágiles las bibliotecas grandes
- Retrasa la serialización del editor hasta que la escritura se asienta, para una escritura más fluida en WebKit
- Reduce el trabajo de maquetación de la paleta de comandos al abrirla y al escribir
- Hace más fluido el redimensionado de la lista de Capítulos en WebKit
- Rasteriza la marca de agua del lienzo una vez por nivel de zoom para un desplazamiento más fluido en WebKit
- Aísla el editor durante el reordenado de Capítulos con teclado para evitar bloqueos de reestilizado

### Fixed
- Evita que cerrar el menú contextual del editor robe el foco o cierre un menú recién reabierto
- Conserva la navegación por teclado en los bordes del árbol de Notas y la Galería cuando las filas están virtualizadas
- Hace enfocables y alternables con Intro los encabezados de grupo del árbol de Notas, y restaura el foco del cambio de nombre en línea
- Mantiene las filas táctiles de la paleta de comandos en 44px para que no se solapen
- Permite que el foco al eliminar un Capítulo llegue a los vecinos fuera de pantalla
- Hace que los destinos de reordenado por arrastrar y soltar y las animaciones FLIP toleren filas virtualizadas

## [0.13.0] - 2026-10-18

### Added
- Control de orden para la barra lateral de Notas, compartido con la Galería, con orden Personalizado, de la A a la Z, de la Z a la A y Última edición (más reciente o más antigua primero)
- Indicador de agarre con flecha para que la opción de orden Personalizado se lea como un orden
- Colores de resaltado de ecos asignados por Eco, con una paleta Okabe-Ito adaptada
- Selector de paleta para los resaltados de ecos con las paletas Okabe-Ito, Vivos y Suaves
- Interruptor «Alternar resaltados de ecos» persistente que se mantiene activo entre editores, reinicios y paradas de Plugins
- Icono de la barra de herramientas para Ecos dibujado con elementos SVG en línea
- Los iconos del manifiesto de Plugin pueden usar elementos SVG en línea en una cuadrícula de 24x24
- Las opciones de Plugin Select pueden mostrar hasta 12 colores de muestra decorativos

### Changed
- API de Plugins actualizada a 0.1.1, con Ecos declarando `^0.1.1` y versión 0.2.0

### Fixed
- El cursor de puntero aparece ahora en las tarjetas de galería de Libros, Notas y Lienzos, y las tarjetas de Lienzo intensifican su sombra al pasar el puntero en lugar de elevarse
- El menú contextual de ortografía ya no cierra la aplicación cuando cambian los elementos de sugerencias
- Los resaltados de Ecos funcionan antes de colocar el cursor y en el editor Efímero
- El interruptor de resaltados de ecos responde con fiabilidad en el primer clic tras un arranque en frío
- Las filas del informe de Ecos siempre muestran la palabra, con una descripción emergente de texto completo al pasar el puntero o al enfocar con el teclado

## [0.12.0] - 2026-10-17

### Added
- Sistema de Plugins: instala, activa y gestiona plugins desde Configuración, con filtros, añadir, eliminar, reinstalar, borrar datos y estado por Plugin
- Aprobación de permisos con hashes de archivo fijados, un paso de revisión para archivos modificados y un modo de desarrollo con recargas vigiladas
- Aportaciones de Plugins en comandos, páginas, entradas de la barra lateral, filas de Configuración, botones de la barra de herramientas y menús de elemento
- API de Plugins que abarca lecturas y escrituras de la Biblioteca, acceso y resaltados del editor enfocado, almacenamiento, navegación, notificaciones, red, secretos, portapapeles e idioma
- Kit de componentes de la interfaz remota renderizada por el anfitrión, además de Frames en sandbox con tokens de tema en vivo y un aviso de interfaz personalizada
- Plugin integrado Ecos para encontrar palabras y frases repetidas, con una página de informe, resaltados en el editor y navegación al eco siguiente y anterior
- Ejecución de Plugins en Android mediante un motor QuickJS con límite de memoria, opcional por plugin a través de las plataformas de su manifiesto
- Botones de alternancia para los controles de Plugins en la barra de herramientas, con estado pulsado que refleja la disponibilidad del plugin
- Plantilla de Plugin, guía de creación y Skill de agente para crear plugins externos

### Changed
- Los plugins integrados ahora empiezan desactivados y con permisos previamente concedidos, con Ecos desactivado por defecto
- Las filas de Plugins en Configuración muestran distintivos de cabecera, un interruptor de activación, nombres localizados y un acordeón de permisos
- Las entradas de Plugins en la barra lateral se colocan después de los destinos principales, mientras Métricas y Configuración siguen fijados abajo
- Las vistas se actualizan cuando las filas cambian por escrituras de plugins, importaciones o restauraciones de versiones

### Fixed
- Android mantiene la aplicación viva y la reinicia cuando muere el renderizador del WebView
- El inicio de sesión en Linux ya no muestra un icono duplicado en la bandeja
- Revelar una fila en Configuración espera a que se monte el control de la fila del Plugin antes de mover el foco
- Ecos mantiene su informe dentro de los límites de la interfaz remota y sigue respondiendo en libros grandes
- Las escrituras de Plugins vacían primero los editores abiertos y se rechazan limpiamente cuando falla un guardado

## [0.11.0] - 2026-10-09

### Added
- La Vista previa del enlace muestra adónde lleva un enlace sin seguirlo al pasar el puntero o dejar el cursor sobre un enlace durante 500 ms
- La Vista previa del enlace incluye destinos de nota, capítulo, encabezado, libro y dirección web con los detalles relevantes
- El clic derecho o la pulsación larga sobre un enlace en un nodo de texto abre Editar Enlace
- Los lectores de pantalla oyen los destinos de los enlaces mediante una región activa de tipo polite

### Changed
- La Vista previa del enlace carga los fragmentos a demanda y los guarda en caché hasta un cambio, un cambio de biblioteca o 30 segundos
- La Vista previa del enlace oculta el icono de tipo para notas, capítulos, encabezados y libros
- Editar Enlace muestra el destino actual

### Fixed
- Escribir [[ crea una marca de enlace estándar en lugar de un nodo atómico, lo que corrige la selección de texto, la edición con clic derecho y las vistas previas
- Elegir una sugerencia de enlace consume el ]] cerrado automáticamente y escribir ] cierra la lista de sugerencias
- Las sugerencias de enlace leen las notas y los libros al abrirse, así aparecen los elementos creados después de abrir el editor
- Cerrar un diálogo restaura el foco sin desplazar el editor lejos del enlace
- Un clic que termina una selección por arrastre dentro de un enlace ya no lo sigue
- Los iconos de la Vista previa del enlace se alinean con la primera línea
- La lista de sugerencias de enlace se desplaza para mantener visible la opción activa

## [0.10.4] - 2026-10-08

### Added
- Opciones de tamaño de la Barra de dictado (Oculta, Compacta, Completa) y un indicador para contraerla hasta el micrófono; Completa sigue siendo el valor predeterminado
- Navegación con flechas del teclado entre widgets y paneles, incluido el movimiento por posición, las salidas por los bordes, la entrada de paneles con F6 y un marco de foco de panel visible
- Tiradores de redimensionado operables por teclado en todos los paneles, con redimensionado por flechas, ancho anunciado y arrastre táctil

### Changed
- Las listas y las cuadrículas de tarjetas son ahora una sola parada de Tab, con los botones de fila o tarjeta alcanzables con las flechas y las salidas por los bordes
- Los tiradores de redimensionado de panel ahora actualizan el ancho del panel en vivo durante el arrastre con el puntero, sin volver a renderizar toda la pantalla
- La navegación con flechas en listas y galerías grandes ahora evita comprobaciones completas de filas o tarjetas, manteniendo el movimiento ágil

### Fixed
- El botón de ajustes de la barra de dictado ahora abre la sección Dictado en lugar de aterrizar en la sección Editor
- El anillo de foco del panel ahora se oculta al escribir, usar el puntero o pulsar Escape, hasta que el foco de teclado se mueve de nuevo
- Escape en un tirador de redimensionado enfocado ahora devuelve el foco al control anterior en lugar de propagarse
- Los grupos por fecha de la lista de Notas ahora se ordenan por edición más reciente primero
- La navegación con flechas mantiene los encabezados del esquema dentro de la fila de su Capítulo, permite que Izquierda salga de una sección de Configuración abierta y aterriza en el texto del editor en lugar del control de tamaño de fuente

## [0.10.3] - 2026-10-03

### Changed
- Mejora el rendimiento de apertura del diálogo de la paleta de comandos evitando trabajo no relacionado
- Mejora el rendimiento del reordenado con teclado en Capítulos, Notas y la configuración de la barra de herramientas aparcando las selecciones de texto durante los arrastres

### Fixed
- Mantiene visibles los destinos de búsqueda de Configuración en la paleta de comandos y estable la barra de desplazamiento del esquema al cargarse la lista de Copias de seguridad
- Evita que la animación del esquema de Configuración parpadee o salte durante el desplazamiento rápido y los cambios de destino a mitad de camino
- Hace que los botones de fila de Notas, como Editar, Duplicar y Eliminar, respondan a Intro y Espacio en lugar de abrir la nota
- Hace accesibles por teclado las filas de la vista de árbol de Notas, con Intro para abrir, Mayús+F10 para el menú de elemento y retorno del foco tras cambiar el nombre
- Corrige el dictado para que «nuevo elemento» cree un elemento de lista y «borra eso» elimine los saltos de línea nuevos sin borrar la frase de encima
- Evita que la tecla que cierra el último diálogo dispare inmediatamente un Comando

## [0.10.2] - 2026-10-02

### Added
- Diálogo de Novedades abierto desde el número de la versión en la barra lateral y en Configuración → Acerca de, con las versiones publicadas más recientes marcadas como Nuevo y un enlace de descarga cuando está disponible
- Comando `global.openReleaseNotes` para la paleta de comandos y la voz

### Changed
- Las comprobaciones de actualización ahora usan las Releases publicadas en GitHub en lugar de etiquetas, así la insignia Nuevo aparece solo cuando se publican todas las compilaciones de cada plataforma
- El esquema de Configuración ahora se anima con suavidad entre secciones en lugar de saltar

### Fixed
- Restaura las ventanas de la bandeja en la primera activación en Linux, incluidas las activaciones ocultas, minimizadas y de arranque en frío antes de que exista la ventana principal

## [0.10.1] - 2026-10-02

### Added
- Esquema de secciones con búsqueda en Configuración y un menú de secciones compacto en paneles estrechos

### Changed
- Unifica las secciones de Configuración en un único ritmo de tarjeta, título y separador
- Mejora el rendimiento de renderizado del esquema de Configuración al desplazarse

### Fixed
- Ancla los menús de texto e imagen a su elemento de activación
- Mantiene la aplicación inerte durante todo el Tutorial cuando empieza desde un modal que se cierra
- Hace que cada inserción, edición y eliminación de nota al pie sea su propio paso de deshacer
- Añade controles de expansión accesibles a las secciones del esquema de Configuración
- Los atajos del editor y las teclas de borrado ahora usan la posición actual del cursor inmediatamente después de moverlo
- Pulsar Escape justo después de extender una selección ahora conserva el último paso de la selección

## [0.10.0] - 2026-10-01

### Added
- Paleta de comandos accesible con F1 / Mod+Mayús+P, con búsqueda clasificada entre comandos, libros, capítulos, notas, lienzos, filas de configuración, páginas anidadas y elecciones recientes
- Dictado sin conexión en la web y en el escritorio de Linux con modelos en inglés y español, un control flotante en la página y gestión de modelos en Configuración → Dictado
- Intérprete de comandos de dictado con comandos de voz para formato y navegación, puntuación dictada, «borra eso», modificadores de números y mayúsculas, pulsar por nombre, teclas de foco y traspaso del dictado entre navegaciones
- Ajustes de Vocabulario de dictado y de Puntuación dictada por idioma para reemplazos de lo oído y lo escrito y el comportamiento de la puntuación
- Comandos de voz personalizados por idioma de dictado y un Editor de atajos para asignar atajos personalizados a cada Comando
- Selector de color accesible compartido en Configuración, el editor, el Lienzo y el Diseñador de Portada, con avisos de contraste y vista previa en vivo
- Acceso por teclado a la barra de la selección con Alt+F10
- Acciones de edición y eliminación de notas al pie en las listas de Notas al pie
- Submenú Estado del capítulo en los menús de elemento de Capítulo
- Reordenado con teclado en la lista de Notas
- Grabación de frases diciendo una frase una vez en los campos de comandos de voz
- Dictado en campos de texto sin formato, incluidos deshacer nativo y rechazo en contraseñas
- La ayuda de atajos muestra los Comandos de voz actuales mientras el Dictado está activo

### Changed
- Barra de título a todo el ancho en el Editor de libro y el editor de notas
- Se quitó la elevación al pasar el puntero en las tarjetas de Libro y Nota
- Se elevó la versión mínima de Android de 7.0/7.1 a 8.0 (API 26)
- Se restringió el acceso a la base de datos de la Biblioteca desde el webview y se reforzó la autorización de SQLite para ATTACH, VACUUM INTO y PRAGMAs
- Los ajustes de dictado ahora usan un único grupo de pestañas por idioma y un selector de idioma compacto

### Fixed
- Hace que la carga de archivos de base de datos de la Biblioteca, la importación y la restauración de copias de seguridad sean todo o nada
- Se recupera de una apertura fallida de la Biblioteca con un mensaje de error y Reintentar en lugar de una Biblioteca vacía, y detiene las eliminaciones en cascada en escritorio
- Mantiene estable la Posición de lectura mientras un Capítulo recién abierto termina de cargar imágenes y vistas de nodos
- Aplica el interlineado como un ajuste de bloque que ajusta el espaciado de las listas y escala el espaciado de párrafos tras Intro
- Corrige los enlaces a encabezados de Notas que nunca se desplazaban a su destino y avisa de los destinos ausentes
- Restaura los colores del botón Exportar en modo oscuro
- Rechaza cerrar un diálogo de exportación ocupado hasta que terminen la generación y el guardado
- Mantiene anunciadas las regiones activas de la aplicación mientras un modal está abierto
- Reconoce «pulsar tap» en español como Tab
- Muestra la barra de dictado en la página efímera
- Permite que Escape detenga el dictado en el Editor de libro
- Asigna por defecto a los Libros y Notas nuevos el idioma de la aplicación del autor o el idioma de su Libro
- Mejora la restauración del foco de teclado y el comportamiento del botón Intro y del botón predeterminado en diálogos, menús, barras de herramientas y formularios

## [0.9.0] - 2026-09-25

### Added
- Añade el Tutorial guiado en una Biblioteca del Tutorial en memoria, que se ofrece en el primer inicio y se puede relanzar desde Configuración o el teclado
- Añade selección y eliminación masiva de copias de seguridad en Configuración, con confirmación y notificación de fallos
- Añade menús de elemento accesibles por toque para notas, capítulos, tarjetas de la galería de Notas y nodos de Lienzo, con pulsación larga, clic derecho o el botón ⋯
- Añade el selector Conectar con… y puertos del nodo seleccionado para las conexiones del Lienzo por teclado y por toque
- Añade el botón Salir del modo enfocado en pantallas táctiles y compatibilidad con el botón Atrás de Android

### Changed
- Cambia el campo Carpeta de copias para mostrar el valor predeterminado efectivo, confirmar con Intro o al perder el foco, revertir con Escape y abrir el selector en la carpeta actual
- Cambia la aprobación de una carpeta de copias personalizada a confirmación nativa, guarda las aprobaciones fuera de las rutas escribibles por el webview y rechaza rutas relativas o con ~
- Cambia la columna Fecha de las copias para seguir el idioma de la aplicación y usar hora localizada de 12 horas
- Cambia el desplegable de estado del Libro para abrirse desde la píldora de estado en lugar del botón de esquina solo visible al pasar el puntero
- Cambia el arrastre de notas y capítulos en pantallas táctiles para iniciarse solo desde el agarre visible; la pulsación larga en el cuerpo de la fila abre el menú de elemento
- Cambia la eliminación de notas para pedir confirmación antes de quitar
- Cambia Añadir separador debajo por una acción siempre visible en los ajustes de la barra de herramientas
- Mantiene sin cambios las acciones al pasar el puntero en escritorio y muestra los controles específicos para toque solo en punteros gruesos

### Fixed
- Corrige la carpeta de copias personalizada para que funcione y se conserve entre inicios
- Corrige el anclaje de los menús de elemento a notas y capítulos visibles y su cambio correcto en clics derechos sucesivos
- Corrige los dibujos guardados del Lienzo que no se renderizaban en Chromium por un SVG de 0×0
- Corrige el desbordamiento de la barra de herramientas del editor para medir la maquetación real y dejar de desplazarse antes de tiempo
- Corrige las recargas de rutas web para que las rutas anidadas ya no abran una página en blanco
- Corrige las tarjetas del Tutorial para que enfoquen el botón Siguiente, de modo que Intro o Espacio avancen por los pasos

## [0.8.1] - 2026-09-16

### Changed
- Sin cambios visibles para el usuario

## [0.8.0] - 2026-09-16

### Added
- Sincronización de Lienzos como elemento sincronizado, con su propio alcance de sincronización y revisión de eliminaciones
- Diálogo de ayuda que lista los atajos de teclado vinculados en la pantalla actual, agrupados por área

### Changed
- La sincronización manual ahora usa por defecto el alcance del editor actual
- Las marcas de tiempo de Última edición de los Libros ahora cambian solo con ediciones de contenido o de título, no con cambios de fijado, orden o estado
- Las etiquetas de la interfaz ahora coinciden con el glosario del dominio tanto en inglés como en español

### Fixed
- En Android, borrar al principio de un elemento de lista de tareas ahora funciona con el teclado en pantalla
- Las ediciones pendientes de notas y libros se guardan al desmontar, los guardados fallidos se reintentan y el Estado de guardado muestra «No guardado» en lugar de perder los cambios
- Las Copias de seguridad ahora incluyen Lienzos, y restaurar una copia solo reemplaza los Lienzos cuando la copia los contiene
- Los avisos de Reinicio, Restauración y fallo de restauración ahora describen con precisión qué se conserva, se reemplaza o se puede recuperar

## [0.7.1] - 2026-09-14

### Added
- El registro de sincronización ahora muestra las escrituras rechazadas

### Fixed
- La sincronización ya no vuelve a crear notas o libros eliminados en otro dispositivo

## [0.7.0] - 2026-09-12

### Added
- La sincronización automática, activada por defecto, se ejecuta al iniciar y 30 segundos después de la última edición local cuando hay sesión iniciada y conexión

### Changed
- La sincronización ahora aplica automáticamente los cambios locales o remotos unilaterales y solo pregunta cuando ambos lados cambiaron
- La sincronización automática pospone los conflictos y continúa más allá de las revisiones de eliminaciones pendientes
- Abrir un libro ya no cuenta como una edición local para la sincronización

### Fixed
- Mantiene viva la sesión de sincronización mientras la aplicación se ejecuta, refrescándola periódicamente y al reconectar en lugar de forzar un nuevo inicio de sesión
- Refresca el libro, capítulo o nota abierto en su sitio tras recibir cambios de la sincronización, en lugar de mostrar contenido obsoleto o volver a montar el editor

## [0.6.2] - 2026-09-12

### Fixed
- Evita que la insignia de guardado del editor vuelva a inactiva demasiado pronto al guardar de nuevo antes de que se dispare el temporizador de reinicio anterior

## [0.6.1] - 2026-09-12

### Fixed
- limpia el reinicio pendiente del estado de guardado al desmontar, para que un temporizador obsoleto ya no actualice el estado de un editor desmontado

## [0.6.0] - 2026-09-12

### Changed
- Versión de mantenimiento.

## [0.5.3] - 2026-09-12

### Changed
- detiene el trabajo por pulsación que escala con la longitud del capítulo (#160)

## [0.5.2] - 2026-09-07

### Fixed
- sale mediante finish() de la actividad en lugar de process::exit (#155) (#158)
- protege la copia de seguridad al cerrar con un intervalo de 6 horas (#154) (#157)
- mantiene la copia diaria fuera de la ruta de inicio y deja de copiar el volcado (#156)
- detiene el bloqueo por falta de memoria al iniciar y el cierre de la aplicación con el botón Atrás (#152)

## [0.5.1] - 2026-09-07

### Added
- gestiona las URL maibuk:// del sistema operativo (#147)

### Fixed
- mantiene la sincronización móvil ágil y serializada (#148)

## [0.5.0] - 2026-08-13

### Added
- Añade la aplicación para Android con compilaciones APK firmadas y compatibilidad específica para móvil con áreas seguras de página completa, manejo del botón Atrás del hardware, volcado de datos en segundo plano, controles de capas de portada y manejo de archivos e imágenes
- Añade el archivado de libros como cuarto estado, con filtro por estado en la galería
- Añade filtros de galería y búsqueda persistentes entre visitas para notas, lienzos y libros
- Añade el filtro de exclusión de etiquetas en las notas
- Añade controles accesibles de color de texto y de fondo del lienzo, con predefinidos comprobados por contraste y colores personalizados
- Añade nodos de texto más grandes en el lienzo que se seleccionan al crearlos

### Changed
- Reemplaza el botón de archivar de la tarjeta del libro por un desplegable de estado para fijar borrador, en progreso, completado o archivado directamente desde la galería, con los libros desarchivados volviendo a borrador
- Oculta los ajustes exclusivos de escritorio y las pistas de atajos de teclado en móvil y Android
- Mejora las maquetaciones adaptativas y el manejo de áreas seguras en móvil y Android, incluidos los editores de página completa y las barras inferiores

### Fixed
- Corrige el solapamiento con la barra del sistema de Android, el desplazamiento duplicado de la página y las acciones duplicadas de Atrás en móvil
- Corrige el desbordamiento del panel de filtros de notas y mantiene el botón de filtros junto al cuadro de búsqueda en paneles estrechos
- Mejora el manejo del portapapeles de imágenes y de las URI de contenido en Android, el redimensionado táctil y los objetivos táctiles de la barra de herramientas del lienzo

## [0.4.20] - 2026-07-18

### Added
- Importación de archivos Markdown por arrastrar y soltar para crear notas y capítulos, con indicadores de inserción posicional y respuesta en tiempo real
- Botón de alineación justificada en la barra de herramientas del editor con el atajo Ctrl+Mayús+J

### Fixed
- Los títulos largos de capítulo se desbordaban horizontalmente y ocultaban los botones de acción
- Indicadores duplicados al soltar archivos en el editor
- El reordenado por arrastrar y soltar no funcionaba tras vaciar la lista de capítulos
- Los botones de acción del capítulo encogían los títulos al superponerse

## [0.4.19] - 2026-07-17

### Added
- Cierre automático opcional de pares de corchetes y comillas en el editor
- Autocompletado de emoji al escribir dos puntos en el editor
- Diálogo de Símbolos (Ctrl+Mayús+O) con búsqueda, recientes y descripciones emergentes para insertar Unicode y emoji
- Búsqueda manual en el diccionario (Ctrl+Mayús+D), con un aviso cuando no hay texto seleccionado

### Fixed
- Confirma la eliminación del lienzo con un diálogo dentro de la aplicación en lugar de un aviso del navegador poco fiable
- La ayuda de atajos de la barra de herramientas del editor ahora lista correctamente los atajos disponibles al abrirse

## [0.4.18] - 2026-07-16

### Added
- Editor de borrador solo de sesión con almacenamiento en memoria, accesible desde la navegación y con el atajo `g e`, con acciones de vaciar y crear nota

### Fixed
- El cursor saltaba en el editor cuando los ecos de contenido obsoleto entraban en conflicto con la escritura reciente

## [0.4.17] - 2026-07-15

### Added
- Navegación por teclado en todas las superficies principales de la aplicación, incluidos diálogos, menús, barras laterales y controles del editor
- Modos de transformación de texto: espejo horizontal, boca abajo, texto al revés y leetspeak, conservando el formato del texto

### Changed
- Se reemplazó la biblioteca de componentes Headless UI por React Aria para mejorar la accesibilidad y la coherencia

### Fixed
- Escribir después de un fragmento de código en línea ahora sale del código correctamente sin insertar un espacio extra
- Las selecciones de varias líneas alternadas como bloque de código ahora se fusionan en un solo bloque en lugar de bloques separados
- El cursor del editor ya no salta al inicio del documento cuando el contenido se guarda con IDs de encabezado asignados automáticamente
- Se eliminó una sombra de borde de página incorrecta que aparecía en algunas maquetaciones del editor
- La navegación de la barra lateral ahora se activa con un solo clic en lugar de requerir doble clic
- El esquema del capítulo aparece directamente debajo de su capítulo activo y admite navegación con las flechas
- Se eliminaron atributos ARIA no válidos y se mejoró la gestión del foco para la tecnología de asistencia

## [0.4.16] - 2026-07-12

### Added
- Las descripciones emergentes de la barra de herramientas ahora muestran los atajos de formato y las pistas de sintaxis Markdown, con las pistas resaltadas con estilo de código

### Changed
- La barra de herramientas del editor ahora es personalizable: los grupos se pueden reordenar por arrastrar y soltar o con el teclado, y un diálogo de ajustes te permite elegir qué controles mostrar. La maquetación de la barra de herramientas es adaptativa, contrae automáticamente los controles en un menú de desbordamiento y ajusta los grupos expandidos

## [0.4.15] - 2026-07-06

### Added
- Descripciones emergentes personalizadas con fichas de teclas de atajo en el editor, el lienzo, las notas y los ajustes
- Persistencia del estado de la ventana de escritorio (tamaño, posición y maximizada) entre sesiones
- El icono de la bandeja ahora indica el estado de sincronización en curso

### Changed
- El diálogo de ayuda ahora muestra los atajos de teclado como fichas de teclas, en coherencia con las descripciones emergentes

### Fixed
- Las fichas de atajos secuenciales ya no tienen un separador de flecha (p. ej., «G N» se muestra como dos teclas adyacentes)

## [0.4.14] - 2026-06-28

### Added
- Añade un diálogo de ayuda de atajos de teclado, accesible con un botón nuevo en la barra de herramientas del editor, que lista todos los atajos activos de la ruta actual
- Añade un espacio de lienzo infinito (mapas mentales) con nodos de texto enriquecido, dibujo a mano alzada, conexiones entre nodos y un panel de herramientas plegable
- Añade un control de margen de página del editor para ajustar el ancho del área escribible, con modos de entrada simple y personalizado
- Añade selección de lenguaje para bloques de código en línea; el resaltado de sintaxis ahora está desactivado por defecto hasta que se elige un lenguaje

### Changed
- Actualiza las fichas de etiquetas para usar colores dinámicos y bordes sutiles, con una distinción visual más clara

## [0.4.13] - 2026-06-24

### Added
- Documenta el selector de idioma del corrector ortográfico en el editor
- Desplegable de orden en la galería de notas (por fecha o título; preferencia guardada)
- Ancho de contenido del editor ajustable con predefinidos, control deslizante y bordes laterales
- Creación de reglas de Limpieza al pegar a partir del texto seleccionado en la vista de código HTML

### Changed
- Las notas ahora usan una marca de tiempo de modificación de contenido independiente; las acciones de organización, como etiquetar o fijar, ya no actualizan la fecha de modificación de la nota
- Los valores de las reglas de Limpieza al pegar se editan en un área de texto que crece automáticamente, y se quitó la descripción emergente de vista previa del destino para evitar desbordamientos

## [0.4.12] - 2026-06-22

### Added
- Resaltado de sintaxis para bloques de código en el editor con lowlight
- Se rehizo la maquetación de las notas

### Changed
- Se mejoró el comportamiento del pegado del editor y de la escritura en Markdown

### Fixed
- El ciclo del tema del sistema ahora respeta el esquema de color del sistema operativo

> Las versiones anteriores están en la página de [GitHub Releases](https://github.com/M4ss1ck/maibuk/releases).
