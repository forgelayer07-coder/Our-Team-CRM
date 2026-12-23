-- The tables of version 1 with made-up rows. Used by test-access.mjs to check upgrades.
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS companies(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id), name TEXT NOT NULL, industry TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS deals(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id), company_id INTEGER NOT NULL REFERENCES companies(id), title TEXT NOT NULL,
  need TEXT NOT NULL DEFAULT '', solution TEXT NOT NULL DEFAULT '', value INTEGER NOT NULL DEFAULT 0, timeline TEXT NOT NULL DEFAULT '',
  decision_maker TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'New', owner_id INTEGER REFERENCES users(id),
  next_action TEXT NOT NULL DEFAULT '', next_date TEXT NOT NULL DEFAULT '', lost_reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS activities(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id), deal_id INTEGER NOT NULL REFERENCES deals(id), type TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id), company_id INTEGER NOT NULL REFERENCES companies(id), deal_id INTEGER REFERENCES deals(id),
  name TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Not started', owner_id INTEGER REFERENCES users(id),
  deadline TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0, received INTEGER NOT NULL DEFAULT 0, link TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id), title TEXT NOT NULL, owner_id INTEGER REFERENCES users(id), due TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0, project_id INTEGER REFERENCES projects(id));
INSERT INTO users(id,name,email,pass,role,created_at) VALUES(1,'Old Admin','oldadmin@x.in','00112233445566778899aabbccddeeff:9ed27133d5ca82e95cac017fcd398e1cbbb85c1d0586b0eacc696928c50205e192b1d19624a28149e75116d92210a7f306ec57193480825d97d73ff7679e4847','admin','2026-12-01T00:00:00.000Z'),(2,'Old Member','old@x.in','00112233445566778899aabbccddeeff:9ed27133d5ca82e95cac017fcd398e1cbbb85c1d0586b0eacc696928c50205e192b1d19624a28149e75116d92210a7f306ec57193480825d97d73ff7679e4847','member','2026-12-01T00:00:00.000Z');
INSERT INTO companies(id,created_at,updated_at,created_by,name) VALUES(1,'2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z',1,'Old Client');
INSERT INTO deals(id,created_at,updated_at,created_by,company_id,title,stage,owner_id,next_action,next_date) VALUES(1,'2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z',1,1,'Old deal','Met',1,'Call','2026-12-24');
INSERT INTO activities(created_at,updated_at,created_by,deal_id,type,text) VALUES('2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z',1,1,'System','Deal created at Met');
INSERT INTO projects(id,created_at,updated_at,created_by,company_id,name,amount,received) VALUES(1,'2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z',1,1,'Old project',1000,500);
INSERT INTO tasks(created_at,updated_at,created_by,title,owner_id,done,project_id) VALUES('2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z',1,'Finished',1,1,1),('2026-12-01T00:00:00.000Z','2026-12-01T00:00:00.000Z',1,'Open',2,0,1);
