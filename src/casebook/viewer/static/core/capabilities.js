// Núcleo: lo que toda plantilla tiene que dejar hacer (es lo que hace el visor hoy). Cada control que lo cumple
// lleva data-cap="<id>" (puede llevar varios separados por espacio); la prueba de navegador monta cada plantilla
// con la sesión de fixtures y revisa que estén todos. Una plantilla nueva lee esta lista; no la cambia.

const CAPABILITIES = [
  // sesiones
  { id: "session-list", what: "lista de sesiones" },
  { id: "session-filter", what: "filtros de la lista: origen, con errores, esta semana" },
  { id: "global-search", what: "búsqueda en todas las sesiones" },
  { id: "live", what: "estado de la conexión en vivo" },
  { id: "follow", what: "«seguir activa»: saltar a la sesión que empieza" },
  // consultas
  { id: "approve", what: "aprobar una consulta que espera" },
  { id: "deny", what: "rechazarla" },
  { id: "cancel", what: "cancelar una consulta que corre" },
  { id: "query-detail", what: "detalle: Resultado / Consulta / Parámetros / JSON" },
  { id: "copy-query", what: "copiar la consulta" },
  { id: "copy-csv", what: "copiar el resultado como CSV" },
  { id: "manual-new", what: "nueva consulta tuya" },
  { id: "manual-repeat", what: "repetir una consulta" },
  { id: "manual-edit", what: "editar y ejecutar" },
  { id: "manual-compare", what: "comparar con la consulta de origen" },
  { id: "pin", what: "fijar una consulta" },
  { id: "mine", what: "«Tus consultas»: las tuyas y las fijadas" },
  // conclusión
  { id: "conclusion", what: "la conclusión de la sesión" },
  { id: "copy-jira", what: "copiar la conclusión o el borrador para Jira" },
  { id: "copy-slack", what: "copiarla para Slack" },
  { id: "draft-history", what: "versiones del borrador" },
  { id: "loop", what: "loop de revisión de la sesión" },
  // visor
  { id: "slack", what: "Slack: estado, analizar y reanalizar" },
  { id: "connections", what: "estado de las conexiones" },
  { id: "recheck", what: "revisar las conexiones ahora" },
  { id: "remote", what: "visor remoto" },
  { id: "version", what: "versión de casebook" },
  { id: "settings", what: "Ajustes" },
  { id: "knowledge", what: "Conocimiento" },
  { id: "skills", what: "Skills" },
  { id: "guide", what: "la guía de bienvenida" },
];
