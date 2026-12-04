# SmartSpace — Full Project Brief and Presentation Script

## 1. Opening statement

“SmartSpace is a constraint-based parametric interior design studio. It helps an interior designer convert a room brief into a measurable room layout, validate furniture placement, explore 3D views, estimate project cost, and generate a quotation. The system also includes a lightweight firm desk for leads, clients, projects, orders, inventory, and reports.

The key idea is that SmartSpace does not present AI as an unexplained black box. Spatial recommendations are based on visible rules and heuristics such as room dimensions, furniture footprints, door clearance, circulation width, and budget. A photo can be used to create an approximate editable plan, but the system does not claim that one photo is an exact 3D reconstruction.”

## 2. Problem being solved

Interior designers commonly move between separate tools for lead management, room planning, furniture selection, costing, quotations, and order follow-up. This creates repeated data entry and makes it difficult to understand how a design decision affects space, cost, and delivery.

SmartSpace brings these activities into one connected workflow:

1. Capture a lead or client.
2. Create a project and define the room.
3. Place furniture on a scaled plan.
4. Check collisions, boundaries, door obstructions, and walkability.
5. Use explainable recommendations to furnish or improve the room.
6. Customize materials, finishes, colors, and hardware.
7. Calculate a parametric estimate.
8. Prepare a quotation PDF and track the order journey.

## 3. Who does what

### Designer

The designer is the primary user of the product. They create projects, define room dimensions, add and arrange furniture, inspect 2D and 3D views, use the AI Studio Coach, customize items, review cost estimates, and prepare quotations.

### Sales executive / business user

The sales or business user manages incoming leads, records contact details, tracks lead sources and statuses, converts interested prospects into clients or projects, and follows project progress from the business dashboard.

### Admin

The admin manages the overall firm workspace and user access. The backend supports admin-only user management and role-based access control. Admins can oversee project, quotation, order, inventory, and reporting data.

### Production / procurement team

The production or procurement team uses orders and inventory. They can follow order statuses, material stock, categories, units, and unit prices, helping connect the approved design to fulfilment.

### Client

The client is represented in the system through client records, project association, quotation details, and contact information. The current interface is primarily an internal studio and operations tool; it is not a separate client portal.

### SmartSpace assist services

The assist layer performs rule-based furnishing, layout optimization, photo analysis, and cost estimation. Its outputs are shown with method labels such as `rules`, `heuristic-optimizer`, `approximate-photo`, `trained model`, or `local formula` so the user can understand how a result was produced.

## 4. End-to-end demo script

### Step 1 — Login and workspace

“The user begins at the login screen. After authentication, the application opens the dashboard inside the main SmartSpace workspace. The sidebar provides access to Dashboard, Leads, Projects, Clients, Quotations, Orders, Inventory, AI Benchmarks, Reports, Vendors, Tasks, and Settings.”

Development seed accounts are documented in the README. These credentials are for development only and must be changed before real deployment.

### Step 2 — Dashboard

“The dashboard gives the business overview: total leads, active projects, orders, revenue, recent projects, and tasks. From here the user can start a new project or jump into an existing project.”

### Step 3 — Lead and client management

“The Leads screen supports searching and filtering by status. A user can add a lead with name, phone, email, source, and status. Lead statuses include New, Contacted, Interested, Not Interested, and Converted.

The Clients screen presents client contact cards with search and an add-client action. A client can then be selected while creating a project.”

### Step 4 — Create a project and room

“The project wizard is split into project information and room setup. The user selects the project name, client, project type, description, room type, room dimensions, and style or budget inputs where applicable. The room is initialized as a parametric space and the user is taken directly into the Design Studio.”

### Step 5 — Design Studio: scaled 2D planning

“The Design Studio is the central feature. The room is represented as a scaled plan so furniture dimensions have meaning. The user can add catalog items such as beds, wardrobes, sofas, tables, doors, windows, rugs, lamps, and plants.

The toolbar supports selecting, moving, rotating, deleting, duplicating, undo, redo, zooming, saving the layout, photo-to-plan, realistic render, and switching between 2D Plan and 3D View.”

The layout state includes room length, width, height, placed items, selected item, zoom level, pricing settings, and edit history. The frontend keeps a local fallback so the studio can still demonstrate core planning interactions if the optional backend is unavailable.

### Step 6 — Spatial analysis

“As items are placed, SmartSpace evaluates the plan. The analysis checks furniture collisions, boundary violations, door obstructions, clearance problems, and a walkability or design score. The result is visible in the studio and is also used by the AI Coach to generate a human-readable recommendation.”

The system is intentionally explicit about the planning model. The recommendation engine uses room dimensions, furniture catalog footprints, an approximate 35% footprint rule for optional furniture, bed-side clearance, foot clearance, wardrobe access, and a minimum-room warning. These are planning rules and heuristics, not structural approval or building-code certification.

### Step 7 — 3D view and design visualization

“The designer can toggle from the 2D plan to a synchronized 3D scene. The 3D view gives a more intuitive understanding of scale, height, camera perspective, and object placement. The layout can also show a reference photo backdrop with adjustable opacity when a photo workflow has been used.”

The Realistic Render action can send the 3D reference image, optional depth map, and structured design metadata to a configured external image provider. Supported provider adapters in the assist service include OpenAI, Google Gemini, Stability, and xAI, depending on environment configuration. This is an optional integration and requires the relevant API key.

### Step 8 — AI Studio Coach

“The AI Studio Coach is an explainable assistant inside the Design Studio. The user selects a style and budget, then chooses one of three actions:

- Auto-Furnish Room: selects suitable pieces using room dimensions, style, budget, and explicit constraints.
- Optimize Clearances: repositions existing pieces using an AABB-style layout optimizer to reduce conflicts.
- Apply Suggested Fix: applies a highlighted placement correction when the analysis finds a collision, boundary problem, or door obstruction.

The coach reports what it placed, how many essentials fit, the floor footprint, what was skipped, and which method produced the result. The user can still drag and refine everything manually.”

### Step 9 — Photo to Plan beta

“Photo → Plan is a beta workflow. The user uploads a JPEG or PNG room photo, supplies a known reference dimension, and can draw a calibration line. The photo analyzer identifies approximate objects, estimates room scale, matches detected objects to catalog items where possible, and imports editable footprints into the studio.

The output is deliberately described as approximate. The depth of hidden objects cannot be recovered from one image, so catalog defaults and visible masks are used. The user reviews the detected items before placing them in the editable plan.”

### Step 10 — Furniture customization

“Selecting a furniture item opens the customization screen. The user can choose material, finish, color swatches, hardware options, and soft-close or similar add-ons. The interface shows a live cost adder. On save, the customization is synchronized back to the room layout and included in quotation data.”

### Step 11 — Pricing and quotation

“The Pricing & Estimation screen shows a cost breakdown and pricing settings. The system calculates item costs, customization adders, labor, overhead, taxes, and totals using the configured settings.

The quotation preview presents the client and project details, line items, summary totals, and quotation status. The frontend includes PDF generation using the quotation data, so the designer can produce a client-facing quotation document.”

The assist service can also provide a project-level cost estimate. If the trained cost model is available, the UI labels the result as an ML regressor. Otherwise, it uses a clearly labeled parametric or heuristic formula fallback.

### Step 12 — Orders, inventory, and reports

“After a quotation is accepted, the business workflow continues through Orders. Orders show order ID, project, client, amount, status, and date, with statuses such as Confirmed, In Progress, On Hold, and Completed.

Inventory tracks raw materials, hardware, stock quantity, units, categories, and unit procurement prices. The user can search inventory and add items through a modal.

Reports & Analytics provides a revenue overview and project status breakdown. AI Benchmarks provides evidence for layout analysis and optimization across synthetic rooms, including rooms improved and score or collision changes.”

## 5. UI feature inventory

### Global UI

- Authenticated application shell with fixed sidebar navigation.
- Active navigation states and protected routes.
- User identity and role display.
- Logout control.
- Toast notifications for saves, failures, and successful actions.
- Responsive cards, tables, modals, form controls, status pills, search fields, and pagination-style controls.
- Lazy-loaded pages so the login route does not load the heavy 3D and PDF code immediately.

### Design UI

- Scaled 2D room canvas.
- Furniture catalog grouped by category.
- Select, move, rotate, delete, duplicate, undo, redo, and zoom controls.
- Item properties panel.
- Synchronized 3D view using React Three Fiber / Three.js utilities.
- Room photo backdrop.
- AI Coach tab and properties tab.
- Collision, boundary, door-clearance, and score feedback.
- Auto-furnish and layout optimization controls.
- Approximate Photo → Plan workflow.
- Realistic render modal.
- Material, finish, color, and hardware customization.
- Save and reload layout state.

### Operations UI

- Dashboard KPIs and recent-project overview.
- Lead table with search, status filter, and add-lead modal.
- Client list with contact details and add-client action.
- Project list and create-project wizard.
- Quotation preview and PDF output.
- Orders table with status pills and search.
- Inventory table with search, add-item modal, stock, and prices.
- Reports and analytics charts or summaries.
- Evaluation page for benchmark evidence.

## 6. Technical architecture

### Frontend

React, Vite, TypeScript, React Router, Zustand, Tailwind-style utility classes, Lucide icons, React Three Fiber / Three.js, and PDF utilities.

The frontend contains the pages, design studio state, local layout algorithms, API client, authentication store, fallback data mode, evaluation runner, and PDF font utilities.

### Backend

Express and Prisma expose authenticated REST endpoints for authentication, dashboard, leads, clients, projects, rooms and layouts, furniture, quotations, orders, inventory, and users. PostgreSQL is the intended persistent database.

The backend includes JWT authentication, role checks, project ownership checks, request validation, rate limiting for login, security headers, CORS configuration, and a health endpoint.

### Assist service

FastAPI exposes endpoints for scene analysis, recommendations, cost prediction, layout optimization, health/status, and photorealistic rendering. The recommendation engine is rule-based and explainable. The cost model is optional and can use a persisted model file or an honest formula fallback. Photo analysis is approximate and can use a pretrained segmenter when the vision dependencies are available.

## 7. What is implemented versus optional or demo-level

### Implemented core

- Main authenticated UI and route structure.
- Project and room creation flow.
- Scaled layout editing with furniture catalog.
- Layout state management with undo/redo.
- 2D spatial analysis and local optimization utilities.
- 3D scene view.
- AI Coach interactions for furnishing and optimization.
- Cost calculation and quotation preview/PDF flow.
- Leads, clients, orders, inventory, reports, and evaluation screens.
- Backend REST routes and Prisma schema for the firm workflow.
- Local fallback mode for core frontend demonstrations.

### Optional integrations

- PostgreSQL persistence through the backend.
- FastAPI assist service.
- Persisted cost prediction model file.
- Pretrained photo segmentation dependencies.
- External photorealistic image providers and API keys.

### Areas to describe carefully in a viva/demo

- Photo → Plan is approximate and editable, not exact reconstruction.
- The recommendation engine is rule-based and heuristic; it is not trained furniture-design intelligence.
- Some navigation entries such as Vendors, Tasks, and Settings currently route to existing pages as placeholders.
- Some table pagination and action buttons are UI scaffolding rather than complete enterprise workflows.
- Development mock/fallback data may appear when services or database persistence are unavailable.

## 8. Suggested closing statement

“In summary, SmartSpace connects spatial design with operational workflow. Its differentiator is the combination of a parametric room editor, explainable spatial checks, AI-assisted but user-controlled layout suggestions, material-aware costing, and quotation generation. The system is designed to make design decisions measurable and traceable while remaining honest about the limits of single-image analysis and optional AI services.”

## 9. One-line answer for quick introductions

“SmartSpace is an explainable, constraint-based interior design and project operations platform that turns room dimensions and furniture choices into validated layouts, 3D views, cost estimates, quotations, and fulfilment tracking.”
