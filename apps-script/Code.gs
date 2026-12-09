/**
 * Lab Storage Map: Google Sheet backend.
 *
 * Paste this whole file into the Sheet's Extensions > Apps Script editor (replacing what is there),
 * set the PASSCODE script property, and deploy as a Web app (see SETUP.md next to this file).
 *
 * GET  -> { ok: true, data: { rooms, units, sections, items } }           (public read)
 * POST -> body { passcode, who, op } -> { ok, data } or { ok: false, error, message }
 *
 * The tabs rooms / units / sections / items / log are created automatically on first use.
 * applyOp() below is a plain-JS copy of src/data/ops.ts; the repo's tests check that both agree.
 */

var TABS = {
  rooms: ['id', 'name', 'x', 'z', 'width', 'depth', 'color', 'partOf', 'version'],
  units: ['id', 'roomId', 'name', 'type', 'x', 'z', 'rotation', 'width', 'depth', 'height', 'version'],
  sections: ['id', 'unitId', 'kind', 'index', 'label', 'version'],
  items: ['id', 'sectionId', 'name', 'quantity', 'unit', 'category', 'notes', 'isExample', 'updatedBy', 'updatedAt', 'version'],
};
var LOG_COLS = ['timestamp', 'who', 'action', 'entity', 'entityId', 'details'];
var ENTITIES = ['rooms', 'units', 'sections', 'items'];

// ---------------------------------------------------------------- web app entry points

function doGet() {
  try {
    return json_({ ok: true, data: readAll_() });
  } catch (err) {
    return json_({ ok: false, error: 'server', message: String((err && err.message) || err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var req = JSON.parse(e.postData.contents);
    var passcode = PropertiesService.getScriptProperties().getProperty('PASSCODE');
    if (!passcode) return json_({ ok: false, error: 'server', message: 'PASSCODE is not set in the script properties' });
    if (String(req.passcode || '') !== passcode) return json_({ ok: false, error: 'bad_passcode', message: 'Wrong passcode' });

    lock.waitLock(20000);
    locked = true;
    var db = readAll_();
    var who = String(req.who || '').slice(0, 60) || 'unknown';
    var out;
    try {
      out = applyOp(db, req.op, who, new Date().toISOString());
    } catch (err) {
      if (err && err.code) return json_({ ok: false, error: err.code, message: err.message, data: db });
      throw err;
    }
    writeChanged_(db, out.db);
    appendLog_(out.log);
    return json_({ ok: true, data: out.db });
  } catch (err) {
    return json_({ ok: false, error: 'server', message: String((err && err.message) || err) });
  } finally {
    if (locked) lock.releaseLock();
  }
}

// ---------------------------------------------------------------- Sheet I/O

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name, cols) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readAll_() {
  var db = {};
  ENTITIES.forEach(function (name) {
    var cols = TABS[name];
    var sh = sheet_(name, cols);
    var values = sh.getDataRange().getValues();
    var header = values[0] || cols;
    db[name] = values
      .slice(1)
      .filter(function (row) {
        return String(row[header.indexOf('id')] || '') !== '';
      })
      .map(function (row) {
        var rec = {};
        header.forEach(function (key, i) {
          if (key) rec[key] = row[i];
        });
        return rec;
      });
  });
  return db;
}

/** Rewrite only the tabs that changed. Everything is stored as plain text so Sheets never reformats it. */
function writeChanged_(before, after) {
  ENTITIES.forEach(function (name) {
    if (JSON.stringify(before[name]) === JSON.stringify(after[name])) return;
    var cols = TABS[name];
    var sh = sheet_(name, cols);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    var last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, Math.max(cols.length, sh.getLastColumn())).clearContent();
    var rows = after[name].map(function (rec) {
      return cols.map(function (c) {
        var v = rec[c];
        return v === undefined || v === null ? '' : String(v);
      });
    });
    if (rows.length) {
      sh.getRange(2, 1, rows.length, cols.length).setNumberFormat('@').setValues(rows);
    }
  });
}

function appendLog_(entries) {
  if (!entries.length) return;
  var sh = sheet_('log', LOG_COLS);
  var rows = entries.map(function (l) {
    return LOG_COLS.map(function (c) {
      return String(l[c] === undefined ? '' : l[c]);
    });
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, LOG_COLS.length).setNumberFormat('@').setValues(rows);
}

// ---------------------------------------------------------------- edit operations (mirror of src/data/ops.ts)

var PARENT = {
  units: { key: 'roomId', entity: 'rooms' },
  sections: { key: 'unitId', entity: 'units' },
  items: { key: 'sectionId', entity: 'sections' },
};
var CHILD = {
  rooms: { key: 'roomId', entity: 'units' },
  units: { key: 'unitId', entity: 'sections' },
  sections: { key: 'sectionId', entity: 'items' },
};

function opError_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

function assign_() {
  var out = {};
  for (var i = 0; i < arguments.length; i++) {
    var src = arguments[i];
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
  }
  return out;
}

function label_(rec) {
  if (rec.name !== undefined && rec.name !== null) return String(rec.name);
  if (rec.label !== undefined && rec.label !== null) return String(rec.label);
  return '';
}

function applyOp(db, op, who, now) {
  var next = { rooms: db.rooms.slice(), units: db.units.slice(), sections: db.sections.slice(), items: db.items.slice() };
  var log = [];
  function note(action, entity, entityId, details) {
    log.push({ timestamp: now, who: who, action: action, entity: entity, entityId: entityId, details: details });
  }
  if (!op || !op.type) throw opError_('invalid', 'Unknown operation');

  if (op.type === 'upsert') {
    if (ENTITIES.indexOf(op.entity) === -1) throw opError_('invalid', 'Unknown table ' + op.entity);
    var rec = op.record;
    if (!rec || !rec.id) throw opError_('invalid', 'Record needs an id');
    var parent = PARENT[op.entity];
    if (parent && !next[parent.entity].some(function (p) { return p.id === rec[parent.key]; })) {
      throw opError_('invalid', 'Parent ' + parent.key + ' does not exist');
    }
    var list = next[op.entity];
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === rec.id) idx = i;
    var stamp = op.entity === 'items' ? { updatedBy: who, updatedAt: now } : {};
    if (idx === -1) {
      list.push(assign_(rec, stamp, { version: 1 }));
      note('create', op.entity, rec.id, label_(rec));
    } else {
      var cur = list[idx];
      if (Number(rec.version) !== Number(cur.version)) throw opError_('conflict', 'Someone else changed this in the meantime');
      list[idx] = assign_(cur, rec, stamp, { version: Number(cur.version) + 1 });
      note('update', op.entity, rec.id, label_(rec) || label_(cur));
    }
    return { db: next, log: log };
  }

  if (op.type === 'delete') {
    if (ENTITIES.indexOf(op.entity) === -1) throw opError_('invalid', 'Unknown table ' + op.entity);
    var target = null;
    next[op.entity].forEach(function (r) { if (r.id === op.id) target = r; });
    if (!target) throw opError_('not_found', 'Already deleted');
    var entity = op.entity;
    var ids = {};
    ids[op.id] = true;
    if (op.entity === 'rooms') next.rooms.forEach(function (r) { if (r.partOf === op.id) ids[r.id] = true; });
    while (entity) {
      var removing = ids;
      next[entity] = next[entity].filter(function (r) { return !removing[r.id]; });
      var child = CHILD[entity];
      if (!child) break;
      ids = {};
      var any = false;
      next[child.entity].forEach(function (r) {
        if (removing[String(r[child.key])]) { ids[r.id] = true; any = true; }
      });
      entity = any ? child.entity : null;
    }
    note('delete', op.entity, op.id, label_(target));
    return { db: next, log: log };
  }

  if (op.type === 'adjust') {
    var delta = Number(op.delta);
    if (!isFinite(delta)) throw opError_('invalid', 'Delta must be a number');
    var j = -1;
    for (var k = 0; k < next.items.length; k++) if (next.items[k].id === op.id) j = k;
    if (j === -1) throw opError_('not_found', 'Item no longer exists');
    var item = next.items[j];
    var quantity = Math.max(0, Number(item.quantity) + delta);
    next.items[j] = assign_(item, { quantity: quantity, updatedBy: who, updatedAt: now, version: Number(item.version) + 1 });
    note('adjust', 'items', op.id, item.name + ': ' + item.quantity + ' -> ' + quantity);
    return { db: next, log: log };
  }

  if (op.type === 'loadStarter') {
    if (ENTITIES.some(function (e) { return db[e].length > 0; })) throw opError_('not_empty', 'The Sheet already has data');
    ENTITIES.forEach(function (e) {
      next[e] = op.data[e].map(function (r) { return assign_(r, { version: 1 }); });
    });
    note('loadStarter', 'all', '', op.data.units.length + ' units, ' + op.data.items.length + ' items');
    return { db: next, log: log };
  }

  if (op.type === 'batch') {
    if (!Array.isArray(op.ops) || op.ops.some(function (o) { return !o || o.type === 'batch' || o.type === 'loadStarter'; })) {
      throw opError_('invalid', 'A batch holds upserts, deletes and adjusts only');
    }
    var curDb = next;
    op.ops.forEach(function (o) {
      var out = applyOp(curDb, o, who, now);
      curDb = out.db;
      log = log.concat(out.log);
    });
    return { db: curDb, log: log };
  }

  throw opError_('invalid', 'Unknown operation');
}
