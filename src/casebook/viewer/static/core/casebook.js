// Núcleo: todo lo compartido bajo un nombre. `casebook.ui` registra las piezas compartidas que otras usan sin
// depender del orden de carga (el editor de consultas y su guía), en vez de colgarse de window.
// El motor de plantillas (casebook.templates) se agrega acá.

const casebook = { api, prefs, model, selectors, store, stream, router, actions, session, capabilities: CAPABILITIES, ui: {} };
