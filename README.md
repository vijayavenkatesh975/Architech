# Planora AI

Planora is an educational, two-dimensional floor planning studio. The sample opens a 40 × 30 ft two-bedroom home named **Maple Residence**. Try the Blueprint and Interior tabs, then select the bed or edit a room measurement. The two views share one set of walls and openings.

**All plans are conceptual. Have a qualified professional verify the design, dimensions, site and applicable regulations before construction.**

## Run locally

Use Python 3.12 or newer. The source archive includes the compiled frontend. A fresh checkout without `web/dist` also needs Node.js and npm. Run every command from the folder containing this README.

### Windows and VS Code

1. Open the folder in VS Code. Install the Python extension if needed. Open a PowerShell terminal.
2. Create the environment and install the Python packages.

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

3. In the command palette, choose **Python → Select Interpreter** and select `.venv\Scripts\python.exe`. The commands here use the full path so activation is optional.
4. For a source checkout or after changing frontend dependencies or Tailwind classes, build the frontend.

```powershell
npm ci
npm run build
```

5. Start the application.

```powershell
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8125
```

Open [the studio](http://127.0.0.1:8125/). API documentation is at [Swagger UI](http://127.0.0.1:8125/docs). Stop the server with Ctrl+C. For development, append `--reload`. If 8125 is occupied, choose another port. Keep the host name consistent because project access uses a host-specific cookie.

### macOS and Linux

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci
npm run build
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8125
```

The default database is a local SQLite file called `planora.db`. Without a Gemini key the assistant is explicitly labelled **Local commands**. Both are suitable for a classroom demo. All frontend fonts, icons, JavaScript libraries and furniture are served locally.

## PostgreSQL

Use a PostgreSQL database for persistent hosted projects. Create a database and a role with permission to create its tables. Copy `.env.example` to `.env` beside the README and set the following value with your connection details.

```dotenv
DATABASE_URL=postgresql+psycopg://planora:password@localhost:5432/planora
```

A standard `postgresql://` URL is accepted as well. Percent-encode special characters in credentials. Restart the server after changing the environment. Check [API status](http://127.0.0.1:8125/api/status) for the selected database dialect.

FastAPI creates missing tables on startup. To provision a fresh PostgreSQL database manually, run the baseline migration with a role that owns it.

```sh
psql -U planora -d planora -v ON_ERROR_STOP=1 -f migrations/001_initial.sql
```

The baseline is idempotent. Apply any future numbered SQL files in order before starting a new release. Switching databases does not copy old projects. Export and import the editable JSON to transfer a design.

- **users** stores an anonymous workspace ID and creation time. A random HTTP-only same-site cookie identifies this browser. Clearing it loses access through the UI. Keep portable JSON copies. There is no password login or cross-device recovery.
- **projects** stores owner ID, revision, update time and the validated project document. The PostgreSQL column uses JSONB. Conflicting updates return HTTP 409.
- **snapshots** keeps the preceding 25 saved revisions per project. Undo and redo use a separate in-memory session history with up to 45 edits. The UI has no snapshot browser.

## Gemini

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey). Restrict it to the intended application and configure a usage limit for your account.
2. Set `GEMINI_API_KEY` in the server environment or local `.env`. Set `GEMINI_MODEL` to a [supported Gemini model](https://ai.google.dev/gemini-api/docs/models) available to your account. The example uses `gemini-3.8-flash`. Restart the server.
3. Check that the composer says **Gemini**. Ask a design question, then try **Increase the master bedroom width to 14 feet**. If the provider rejects a request, check the model name, key, access and quota. The application won't simulate a model reply.

The backend calls [generateContent](https://ai.google.dev/api/generate-content) with a structured JSON schema. Enabled Gemini requests transmit the project, furniture, most recent eight chat entries, selection, catalog names and prompt to Google. Avoid entering private details. Keep the API key out of the browser, exported documents and version control. If a key is configured, restrict access to the demo before exposing it online. A public unrestricted instance can consume the server's API quota.

A model may return a conversational answer or a single typed operation. Pydantic rejects unknown actions and additional fields. The server looks up IDs, applies the command to a copy supplied in the request and validates the resulting architecture and furniture. It discards failed changes. A model cannot submit wall polygons. Local commands use a deterministic parser and the same executor. General conversation requires Gemini.

## Working in the editor

- **Project menu** opens when you click the name beside the logo. Create a new unfurnished project, rename, open, duplicate, delete, import JSON or change settings. Save with Ctrl+S. Completed edits autosave after 1.2 seconds. Form changes take effect when you click **Generate plan**.
- **Plot and building** accept width first and length second. Changing the plot or uniform setback resets the footprint to the available rectangle. Adjust it under **Footprint & setbacks** to make it smaller. The sample has no setback. Start around 80 × 36 ft when trying two flats. The template requires a shared corridor. Stairs are included automatically on multi-storey buildings.
- **Measurements** use integer millimetres internally. Input fields use decimal feet, inches, metres or centimetres. For 12 ft 6 in enter 12.5 ft or 150 in. Imperial drawing labels round to the nearest inch. Wall thickness and opening sizes are entered in mm. Room spans reference wall centrelines. The area badge gives gross footprint per storey.
- **Rooms** can be selected on the blueprint or in the room list. Set a width or length and click Generate plan. Edited spans constrain shared rows or columns. Lock a value to protect it from a later change. Apply an unlock before changing that locked value. Reset measurements clears explicit room sizes and extra windows. Mirror and swap zones adjust arrangements within the templates.
- **Orientation** uses the lower edge as the front facade. The north pointer rotates according to the selected building facing. Road direction is stored separately and shown in the Vastu report. It does not route a driveway. Vastu is a traditional preference. Off, score, optimize and strict modes respectively skip, assess, compare or require the configured preferences. A score of 100% can be impossible for a given footprint.
- **Generate interiors** approves furnishing for the current floor. The sample already includes a furniture arrangement. Regeneration replaces that arrangement. Generate plan may refit furniture on all edited storeys when the geometry changes. Undo reverses a refit. Changing tabs alone preserves every position.
- **Furniture** can be dragged between rooms, resized with handles, rotated freely or by 90°, flipped, tinted, replaced, duplicated, moved in the layer stack and removed. The inspector uses centre coordinates measured right and down from the building's upper left. A failed clearance check restores the previous object. Use the placement-room selector and click a library tile to add a piece. Choose Auto to let the server find a room. Wall snapping is in the interior panel. The magnet toggles a 100 mm grid snap. The visual dot grid adapts to zoom.
- **Floor selector** switches between storeys. A new storey copies the current interior the first time you visit it. Each then has independent furniture and finishes. All storeys share the same walls. An upper-floor bay above a parking space is labelled as terrace.
- **Navigation** uses mouse wheel or +/− to zoom, H to pan, V to select, F to fit, Ctrl+Z and Ctrl+Y to undo and redo, Ctrl+D to duplicate and Delete to remove. Use the padlock to protect the architecture. Open the collapsed sidebars on smaller screens.
- **Export** writes the current floor as a clean PNG or A3 PDF in either mode. Export includes dimensions, labels, the north pointer and a conceptual-design notice regardless of editor visibility. PDF output contains a raster image. Editable JSON includes all storeys, settings and up to 100 chat entries. Use the project menu to reimport it.

### Example local commands

- Generate a 2BHK house within a 40 × 30 feet plot.
- Make the kitchen southeast-facing.
- Add an attached bathroom.
- Add a window to the master bedroom.
- Change the flooring to marble.
- Rotate the master bed by 90 degrees.
- Make the sofa face the TV.
- Swap the stove and sink positions.
- Replace the dining table with a four-seater.
- Lock the walls.
- Undo the previous modification.

Name a room or select an object to disambiguate matches. Opposite-wall moves, washer placement between bedroom entrances, rotation, L-shaped platform replacement and other actions can fail for lack of clearance. Try a different room, a smaller item or a manual edit.

## Source map and design

| Path | Responsibility |
| --- | --- |
| `app/main.py` | FastAPI endpoints and static studio |
| `app/schema.py`, `app/units.py` | Versioned document, validation types and unit conversion |
| `app/geometry.py`, `app/validation.py` | Parametric templates, room constraints, segmented walls, openings and connectivity |
| `app/vastu.py` | Compass rotation, rule scoring and template search |
| `app/interiors.py`, `app/floors.py` | Shapely collision checks, furnishing and storey state |
| `app/assistant.py` | Gemini adapter, local command parser and action executor |
| `app/db.py`, `migrations/` | SQLAlchemy models, storage, revision checks and PostgreSQL schema |
| `web/index.html`, `web/style.css`, `web/base.css` | Responsive editor and Tailwind entry point |
| `web/studio.js`, `web/panel.js` | Project operations, controls, inspector, history and export |
| `web/canvas.js`, `web/drawing.js` | Eight Konva layers, viewport, SVG symbols, procedural material textures and rendering |
| `web/assets/`, `scripts/assets.py` | 35 original SVG objects with blueprint variants and physical metadata |
| `web/sample.json` | Portable furnished example. The studio opens an equivalent sample for new visitors |
| `tests/` | Unit, API, PostgreSQL and headless browser checks |

The authoritative JSON schema is available at [GET /api/schema](http://127.0.0.1:8125/api/schema). Version 1 contains `config`, `plan`, active-floor `items`, `finishes`, `wallColor`, `floor`, `otherFloors`, `locked`, `unit`, `name` and `chat`. The plan is regenerated from constraints for equality checks when importing or saving. A file with edited raw wall coordinates will be rejected.

Room templates recursively divide a rectangle along horizontal and vertical axes. The solver reserves fixed sizes and minimum room spans, then distributes available space by weight. Adjacent room boundaries form walls. Openings grow a connected access graph from an entry. Shapely checks intersections, clearances, rotated footprints and connected walking space between door approaches. Sink and stove footprints can sit fully on a platform. The eight Konva layers separate grid, floors, walls, openings, furniture, dimensions, transform controls and warnings. Blueprint symbols are noninteractive outlines of the same items.

## Tests and maintenance

```powershell
.venv\Scripts\python.exe -m pytest -q
.venv\Scripts\python.exe -m pip install playwright
.venv\Scripts\python.exe tests/browser.py
```

The browser test uses an installed Chrome by default. Set `BROWSER_CHANNEL=msedge` for Edge. It runs an isolated server on 127.0.0.1 port 8124, forces local command mode, uses an ignored SQLite database, and saves screenshots and downloads under `.artifacts/`. Set `PLANORA_EXAMPLES=1` to also export the unmodified sample into `examples/`.

To test PostgreSQL, set `PLANORA_TEST_POSTGRES` to a disposable PostgreSQL database URL and run `python tests/postgres.py` from the environment. This executes the baseline migration, creates an anonymous test user, checks save, read and update, then deletes its test project. The Gemini transport test uses a controlled HTTP response. It needs no live key and cannot confirm model availability.

Run `python scripts/assets.py` to rebuild the original SVG library, then restart the server to load its catalog. Run `npm run build` to refresh the browser runtime and licenses. Frontend libraries include Konva, jsPDF, Lucide, Inter and Tailwind CSS. Their license files are copied into `web/dist`.

## Render deployment

1. Put the application source, migration, package lock and `render.yaml` in a private Git repository. Exclude local databases, `.env`, virtual environments and test outputs.
2. Create a Render Blueprint from the repository. Review the proposed web service, PostgreSQL instance and plan charges before approving. The [Blueprint reference](https://render.com/docs/blueprint-spec) describes the database connection binding.
3. Configure the server-only Gemini key if desired. Select a model enabled for your account. Use secure cookies over HTTPS. The Blueprint builds frontend assets using npm, installs Python dependencies, binds Uvicorn to the service port, and creates missing tables on startup.
4. Verify `/api/status`, save a test project, reload it and export JSON. Restrict the audience to the intended demo group. Add authenticated accounts and request limits before operating a public service.

## Scope and limitations

- The supplied brief contained no reference image files. Maple Residence is an original interpretation of the written specification.
- Supported layouts are rectangular, with one or two flats and up to three storeys. The available arrangements are bounded by the slicing templates. Building type is descriptive. Flat count drives the shared corridor. Room locks, directional preferences and setbacks can make a request infeasible.
- Furniture uses shaded top-down SVGs and generated material patterns. This is a 2D illustration. Placement uses a finite search and conservative door clearances. A rejection can mean that no tested candidate worked. All clearance rules are simplified design heuristics.
- Future improvements include free-form partition editing, richer per-storey architecture, account recovery, a revision viewer and additional placement strategies.
- There are no structural, foundation, reinforcement, BIM, building approval or construction certification functions.
