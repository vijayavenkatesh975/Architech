# Architech

[Open the live studio](https://architech-bxcb.onrender.com/) · [Try a detached 2BHK](examples/2BHK-test.md) · [Download a practice drawing](examples/trace-house.svg) · [API explorer](https://architech-bxcb.onrender.com/docs)

Architech is a browser-based floor plan studio for exploring house layouts, furniture placement and parking. Start from measurements, sketch freely, or trace a drawing you already have. The same project holds the plan, furniture, measurements and orientation.

**Save a portable copy.** Projects autosave in IndexedDB in this browser profile for this site. Clearing site data can erase them. Export editable JSON to back up or move a project. The hosted demo may take a moment to wake up.

## Guided house design

Open **User Manual** for a walkthrough. Switch to Advanced to expose more drafting controls. Open **AI House Generator** and try the sample below.

> I have a 40 × 50 ft plot. I want an independent east-facing 2BHK with two attached bathrooms, a common bathroom, living, dining, kitchen, pooja, car and bike parking and stairs to an open terrace. Ground floor only.

1. Review the extracted fields. The local parser works without a Gemini key and understands a smaller vocabulary. Verify numbers and omitted features before proceeding. Online parsing sends your description to Gemini.
2. Adjust the illustrative setbacks, wall thickness and optional Vastu preferences. The solver compares mirrored layouts. Its template supports one to three bedrooms and one to three floors. It assumes one common bath, living, dining and kitchen. Automatic en suites apply to the ground floor and convert the design to independent shapes.
3. Check Blueprint dimensions and warnings. Room spans follow wall centrelines. Clear areas in the report deduct wall coverage. Parking assumes straight access and needs a separate turning check.
4. In Interior try “Apply marble flooring to the kitchen”. Use room controls to change finishes. Check detection and calibrate imported plans before relying on dimensions.
5. Open Final Preview and inspect the current floor. Choose Fit or a scale that fits the sheet. Finalization is reversible. Use Print / Save PDF with matching A3 or A4 paper, 100% scale, background graphics enabled and browser headers disabled. The report uses inline SVG for linework and raster references for scans. Check a known span on paper before relying on print scale. Keep a separate JSON backup for editing.

![Reviewing the house description](docs/screenshots/requirements.png)
![Ground floor with en suites and parking](docs/screenshots/new-house.png)
![Printable review and area schedule](docs/screenshots/report.png)

## Try it in five minutes

1. Choose **Set dimensions**. Enter a width of **40 ft** and a length of **30 ft**, select **Independent house** and **2 BHK**, then click **Generate plan**. Alternatively, use the project menu to open the furnished example or the [50 × 40 ft East Garden house](examples/East-Garden-2BHK.json).
2. Select a room. Pull an edge handle or type a measurement in its properties. Try a wall, door or window. Connected geometry, dimension locks and clearance checks apply in Blueprint. A rejected edit leaves the last valid geometry intact.
3. Open **Interior**. Drag an item from the library or choose a room and click an item. Use **Generate interiors** for an automatic layout. Inspect any pieces listed in **Unplaced** after a layout change.
4. Open the compass to set the front, entrance sector or a preferred room direction. The bottom edge is the building front, so a new south-facing project shows north at the top. The eight-direction dial rotates the labels. Vastu comparisons are optional.
5. Use the project name to rename or reopen a saved project. Export a PNG for sharing, an A3 PDF, a vector SVG or an editable JSON file. **Project menu → Import JSON** restores the complete project.

![Interior mode with an editable furniture selection](docs/screenshots/selected.png)

## Moving between Draw, Blueprint and Interior

Start with a manual room, import and calibrate a drawing, or generate a house. Switch tabs directly. All three views share one open project, zoom, pan, undo stack and browser save. Switching tabs does not convert the project. **Resume** reopens a saved project on the same browser and site.

- **Draw** lets you trace, add objects and edit dimensions. Watch the measurement strip while dragging. Polygon previews include the last edge, angle and enclosed area from the third point.
- **Blueprint** shows line symbols on a drawing. Select a room and edit its width or depth. A matching full-edge neighbour adjusts with it. Slide a straight, full-length shared wall across two aligned rectangular rooms to change their widths. Locked neighbours and spans under 900 mm block that operation.
- **Interior** brings the furniture library forward on manual and imported plans. Select a piece, use **Face towards** to rotate it and **Preferred location** to set an optional compass target. Use **Review drawing** to compare positions and inspect possible access conflicts.
- Switch back to Blueprint to amend the rooms. Use Undo and Redo in the toolbar or type either word into the assistant. Save, then export editable JSON for a portable copy. History lasts for the current session.

Generated plans keep their connected room model. Draw adds overlays to them. Explicit conversion or subdivision changes the representation to editable drawing objects. A traced image remains an underlay. Only marked geometry can participate in measurements and wall links. Partial edges, angled walls and complex junctions need manual inspection.

## Reading the blueprint

Open **Blueprint** and enable **Dimensions** (ruler icon). The top and left dimension chains show spans along the boundary. The other two sides show the configured footprint. Separate plot dimensions appear when the site is larger. On imports the outer dimensions describe the calibrated sheet, which can include margins.

Rooms show width × depth and area. **Max** denotes the overall spans of an irregular room. Its area follows the polygon, including the cut-out for an attached bathroom and its partition. These spans are model measurements, not finished clearances. Select a subdivided room to inspect individual edge lengths. Feet and inches round to the nearest half inch. Export options control dimensions separately from the canvas toggle.

![Blueprint with two attached bathrooms and dimension chains](docs/screenshots/blueprint-house.png)

## Two attached bathrooms

1. Start with a 40 × 30 ft independent house and **2 BHK**. Open **Room configuration**, check **Attached bathroom in each bedroom** and generate. The existing common bath stays in the layout.
2. For just one bathroom, generate without the checkbox. Select the bedroom and use the split control in its properties. Try a 5 × 7 ft attached bathroom. Let the editor find a clear corner or choose one yourself. Move any conflicting furniture first.
3. Drag a partition to change the bathroom size. Check the remaining bedroom area and the connecting door. Reopen the subdivision controls to change the split or merge it back into the bedroom.

![Two bedrooms with their own bathrooms](docs/screenshots/subdivision.png)

Splitting converts the plan to Draw. Export JSON before conversion to keep a connected template too. Each axis-aligned rectangular parent supports one rectangular subdivision. A corner cut creates an L-shaped remainder inside the same footprint. Check door clearance and walking space manually.

### Site and direction

Enter the four setbacks to see the available footprint. Choose optional room preferences before generation to compare up to four variants. Open the compass to change orientation or show the Vastu zones. Select a furnishing to inspect its facing and rotate it. Preferences are advisory and may conflict. Review the actual result.

### Drawing by measurement

In Draw, drag a room or wall and watch the live measurements. Use Enter for exact measurements during placement. For a polygon, click successive corners and press Enter to finish. Shift-select multiple objects, copy and paste with Ctrl+C and Ctrl+V, or right-click for editing actions. Use **Review drawing** to look for conflicts.

![Room preview with live dimensions](docs/screenshots/drawing-live.png)

Use export options to include labels, measurements, furniture, setbacks or zones in visual exports. DXF provides simplified millimetre linework. Use JSON to retain editable relationships and settings. Stair turns and parking footprints are schematic. Verify manoeuvring, access and construction dimensions separately.

## Drawing tools

Use **Draw by hand** for an empty sheet or **Draw** to add objects over a connected plan. Set **Drawing size** on a blank sheet. Select a tool and click the canvas, or drag a tile onto the sheet.

| Category | Tools and controls |
| --- | --- |
| Structure | Rooms, walls, partitions, openings, balconies, lifts and stairs |
| Interiors | Beds, sofas, dining tables, storage, kitchen fixtures, bathroom equipment and decor |
| Site | Parking areas, driveways, entry and exit paths, cars, bikes and scooters |
| Annotations | Text, editable dimensions and two-point measurement |
| View | Wheel zoom, pan, fit, dot grid, grid snap, alignment guides, layer visibility and light or dark theme |
| Properties | Centre coordinates, width, depth, rotation, room type, colour and object lock |

**Connected and independent editing.** In Blueprint, moving shared walls keeps rooms joined. In Draw, **Edit generated shapes** converts the generated floors into independent objects for arbitrary rotation, duplication, swapping and deletion. Undo restores the conversion during the session. Export JSON beforehand to keep both versions. The independent version uses overlap and sheet-boundary warnings. Draw can adjust matching full edges and linked partitions. Arbitrary wall networks are unsupported. Finish patterns are symbolic. Draw understands limited local commands such as adding an attached bathroom to a bedroom. Use Blueprint for Gemini-assisted template changes. Labels and objects are separate from the original imported pixels.

Select two objects with Shift-click and use **Swap positions**. On touch screens, enable **Select multiple** under **Layers & units**. Use the object list to reach shapes beneath furniture. Layer switches affect independent objects and the imported background. Hidden objects still occupy space during automatic placement.

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd + S, Z, Shift + Z | Save, undo, redo |
| V, H, F | Select, pan, fit |
| Ctrl/Cmd + D, Delete | Duplicate or delete a selection |
| Ctrl/Cmd + A, R, arrow keys | In Draw, select all visible objects, rotate 90° or nudge |
| Esc | Cancel the current tool or selection |

### Import and correct an existing plan

1. Choose **Import plan** or **Project menu → Import drawing**. Try [trace-house.svg](examples/trace-house.svg). Download the raw file from GitHub.
2. The original view becomes a fixed background. Review the suggested walls, doorways, windows and rectangular rooms. Select a suggestion to move, resize, reclassify or delete it. Draw missing boundaries and assign the correct **Room type**.
3. Choose **Calibrate scale**. Click the ends of a known distance and enter its real length in the displayed unit. In the example the upper outside wall spans **10 m** between the corner centrelines. Calibrate before decorating because scale changes resize all drawing objects.
4. In **Manual interior**, drag items into place. **Automatic interior** prompts for scale when needed. **Auto interiors** fills marked rooms and **Furnish room** limits placement to the selected room. Existing furniture, walls, openings and marked paths constrain the search. Review the result and adjust each piece as needed.

![Imported plan after calibration and automatic furnishing](docs/screenshots/imported.png)

| Input | What to expect |
| --- | --- |
| PNG, JPG, JPEG | Flat image up to 16 megapixels. Use a cropped, high-contrast scan. Room types are estimates without text recognition. |
| PDF | Choose a page of an unlocked drawing. Embedded text can help identify rooms and dimension labels. |
| SVG | Self-contained linework up to 2 MB. Expand references, inline styles and remove scripts, filters and embedded images. |
| DXF | ASCII model space with lines, polylines, circles, arcs and basic text. Drawing units can supply an initial scale. Explode blocks first. |
| DWG | Open in AutoCAD or ODA File Converter and export an ASCII DXF such as 2013. Another option is printing a single floor to PDF. Direct DWG parsing is unavailable. |
| Project JSON | Up to 10 MB. Restores editable objects, floors, materials, conversation and any drawing preview. |

Drawing uploads are limited to 8 MB. Previews are rendered at up to 1,600 pixels on the long side. Detection uses line runs, gaps and enclosed regions, and works best for straight, axis-aligned walls. Curves, dense annotations, open plans and skewed scans can produce missing or incorrect suggestions. Dimensions derived from an uncalibrated preview are estimates. There is no OCR for raster text. SVG exports contain vector geometry and embedded images where necessary. Keep the source drawing and the JSON file for future edits.

### Parking demo

Create a **54 × 44 ft** drawing, then choose **Site & parking → Parking**. Place the area near the centre. Select the vehicle type and **Arrange parking**. The default area fits three car bays. Each vehicle and the access aisle can be moved or resized.

![Three generated parking spaces with a separate access aisle](docs/screenshots/parking.png)

The demonstration uses a 1.85 × 4.6 m car, a 2.6 × 5.3 m bay and a 6 m aisle. Bikes and scooters use smaller templates. The planner checks obstructions and reserves access space. It does not simulate steering paths, verify street access or certify local building regulations. Have a qualified professional review any plan before construction.

## Run locally

Use Python 3.11 or newer, Node.js 20 or newer, npm and Git. Run all commands from the repository directory. No database setup is required.

### Windows PowerShell

```powershell
git clone https://github.com/vijayavenkatesh975/Architech.git
Set-Location Architech
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci --include=dev
npm run build
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --reload-dir app --port 8126
```

### macOS or Linux

```sh
git clone https://github.com/vijayavenkatesh975/Architech.git
cd Architech
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci --include=dev
npm run build
.venv/bin/python -m uvicorn app.main:app --reload --reload-dir app --port 8126
```

Open [localhost on port 8126](http://127.0.0.1:8126/) and press Ctrl+C in the terminal to stop. For an existing checkout, skip cloning and start from that project's directory. A missing `web/dist` usually means the npm build has not run.

### Configuration and assistant

No account or API key is required for local commands. On a generated plan, try “Make this a 3 BHK”, “Change flooring to marble” or “Rotate the sofa 90 degrees”. For conversational edits, copy `.env.example` to `.env` once, add your own Gemini key privately and restart the server. With Gemini enabled, the server sends a reduced project description and recent messages to the model. Use non-sensitive demonstration plans.

| Variable | Purpose |
| --- | --- |
| `ARCHITECH_LEGACY_API` | Leave unset. Only legacy server storage tests need the old API and optional `DATABASE_URL`. |
| `GEMINI_API_KEY` | Optional server-side secret. Keep it out of Git, screenshots and the browser. |
| `GEMINI_MODEL` | Defaults to `gemini-3.5-flash-lite`. Choose a model available to your key. |
| `SECURE_COOKIES` | Use `false` for local HTTP and `true` for hosted HTTPS. |

## System architecture

```mermaid
flowchart LR
    UI[Browser controls and history] --> K[Konva connected plan]
    UI --> D[SVG drawing layer]
    UI --> E[PNG PDF SVG JSON exports]
    UI <-->|JSON or file upload| A[FastAPI and Pydantic]
    A --> G[Geometry and Shapely clearances]
    A --> I[Drawing import and OpenCV]
    A --> C[Local commands or Gemini]
    C --> G
    UI --> S[IndexedDB project storage]
```

The browser stores measurements as integer millimetres and converts the display units on demand. Vanilla JavaScript modules share the project and undo history. Tailwind CSS, custom CSS, Lucide and Konva provide the studio interface. jsPDF creates PDFs. FastAPI validates edits and runs geometry and placement checks. File readers use Pillow, PDFium, resvg and ezdxf. The theme preference lives in browser storage.

```text
app/
  main.py, schema.py, db.py        API, data validation and saved projects
  geometry.py, editing.py          Connected architectural model
  interiors.py, layout.py          Furniture and parking clearances
  plan_import.py                   File readers and detection
  rooms.py, review.py             Subdivision and drawing checks
  assistant.py, compass.py         Commands and orientation
web/
  index.html, studio.js            Workspace, project history and exports
  canvas.js, drawing.js            Connected plan rendering
  architecture.js, panel.js        Selection and property panels
  draft.js, draft-panel.js         Independent editor and tool library
  symbols.js, assets/              SVG rendering and original object library
scripts/                           Frontend assets and packaging
tests/                             API, geometry and browser tests
examples/                          Practice drawings and projects
docs/screenshots/                  Studio screenshots
render.yaml                        Render Blueprint
```

In `web/`, planning.js and geometry.js manage site and drawing geometry, commands.js handles local instructions and storage.js saves browser projects.

## Tests

Run `python -m pytest -q` in the project environment. Browser checks use a temporary local server on a free port and Chrome. Install the optional test dependency with `python -m pip install playwright`. With the virtual environment active and Chrome installed, run these PowerShell commands.

```powershell
python tests/browser.py
$env:PLANORA_EDITOR_TEST = "1"
python tests/browser.py
Remove-Item Env:PLANORA_EDITOR_TEST
$env:PLANORA_DRAFT_TEST = "1"
python tests/browser.py
Remove-Item Env:PLANORA_DRAFT_TEST
$env:PLANORA_PLANNING_TEST = "1"
python tests/browser.py
Remove-Item Env:PLANORA_PLANNING_TEST
$env:ARCHITECH_GUIDE_TEST = "1"
python tests/browser.py
Remove-Item Env:ARCHITECH_GUIDE_TEST
```

## Deploy from GitHub to Render

The [live service](https://architech-bxcb.onrender.com/) tracks `main`. For a fork, create a Blueprint from [render.yaml](render.yaml) or create a Python Web Service and connect the GitHub repository. Leave the root directory empty. The [Render Blueprint reference](https://render.com/docs/blueprint-spec#autodeploytrigger) describes automatic deploys.

| Setting | Value |
| --- | --- |
| Branch and auto-deploy | `main` and **On Commit** |
| Runtime and instance | Python 3, Free |
| Build command | `pip install -r requirements.txt && npm ci --include=dev && npm run build` |
| Start command | `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health check | `/api/status` |
| Environment | `SECURE_COOKIES=true`. Add the optional Gemini key in Render's Environment page. Projects stay in the browser. |

After deployment, check [service status](https://architech-bxcb.onrender.com/api/status), generate a plan and export a JSON backup. The status endpoint reports whether a key is present. A successful assistant response verifies model access.

## Future enhancements

- OCR and editable polygon rooms for irregular scans.
- Multi-page import and richer DXF block and dimension support.
- Vehicle turning-path simulation and site-specific clearance profiles.
- PostgreSQL, user accounts, cloud backup, version history, device sync and multi-user editing.
- Advanced 3D, structural design, electrical and plumbing plans, cost estimates, native DWG and local building regulation checks.
