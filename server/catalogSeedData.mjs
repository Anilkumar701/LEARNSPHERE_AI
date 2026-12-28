/**
 * Curated Free Courses & Roadmaps Catalog (18 tracks total:
 * 6 W3Schools, 6 GeeksforGeeks, 6 roadmap.sh).
 *
 * Every track includes:
 *   - 2-3 verified live YouTube tutorial videos (oEmbed-checked HTTP 200)
 *   - 4 structured multi-page study note pages (generated as downloadable PDFs
 *     and pre-indexed for the low-token AI Tutor and Quiz Generator)
 *   - Direct official external platform URL
 */

export const CURATED_TRACKS = [
  // =========================================================================
  // W3Schools (6 tracks)
  // =========================================================================
  {
    id: 'w3-html-css-js',
    slug: 'w3-html-css-js-fullstack',
    platform: 'W3Schools',
    title: 'HTML, CSS & JavaScript Full-Stack Web Development',
    external_url: 'https://www.w3schools.com/',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'AIML', 'Common'],
    semester: 3,
    subject: 'Web Technologies',
    level: 'Beginner',
    duration_hint: '12–16 hrs',
    description: 'Master semantic HTML5, responsive CSS Flexbox/Grid, modern ES6+ JavaScript, and DOM manipulation.',
    filename: 'W3_HTML_CSS_JS_FullStack_Notes.pdf',
    videos: [
      { id: 'HGTJBPNC-Gw', title: 'HTML & CSS Full Course for free', channel: 'Bro Code', duration: '4h', timestamps: ['00:00 HTML Basics', '01:05 Forms & Semantic Tags', '02:00 CSS Flexbox & Grid'] },
      { id: 'lfmg-EJ8gm4', title: 'JavaScript Full Course for free', channel: 'Bro Code', duration: '12h', timestamps: ['00:00 Variables & Types', '03:20 Arrays & Objects', '06:45 DOM & Events', '09:30 Async/Fetch'] },
    ],
    pages: [
      { page: 1, heading: 'Semantic HTML5 & Document Structure', text: 'HTML5 defines document structure with semantic elements (header, nav, main, article, section, footer) improving accessibility (ARIA and screen readers) and SEO. Forms use input types (email, password, date), label associations, and native validation attributes (required, minlength, pattern). Always include the HTML5 doctype declaration, UTF-8 charset, and responsive viewport meta tag.' },
      { page: 2, heading: 'Modern CSS Box Model, Flexbox & Grid', text: 'Every element follows the Box Model: content, padding, border, margin. Set box-sizing: border-box globally for predictable widths. Flexbox handles 1D row/column alignment (display: flex, justify-content, align-items, gap). CSS Grid handles 2D page layouts (grid-template-columns with repeat auto-fit minmax). Media queries enable mobile-first responsiveness.' },
      { page: 3, heading: 'ES6+ JavaScript & DOM Manipulation', text: 'Use const by default and let when reassigning (avoid var due to function scoping). Arrow functions, template literals, destructuring, spread/rest operators, and array methods (map, filter, reduce) keep code concise. Select DOM nodes via querySelector/querySelectorAll, update textContent safely rather than untrusted raw HTML injection, and bind listeners with addEventListener.' },
      { page: 4, heading: 'Async JS, Fetch API & Exam Recap', text: 'Asynchronous workflows rely on Promises and async/await with try/catch error handling. The Fetch API sends HTTP requests and returns a Promise resolving to a Response; parse JSON after verifying response.ok. Use event delegation on parent containers to optimize repeated list listeners.' },
    ],
  },
  {
    id: 'w3-sql-db',
    slug: 'w3-sql-relational-db',
    platform: 'W3Schools',
    title: 'SQL & Relational Database Design',
    external_url: 'https://www.w3schools.com/sql/',
    primary_branch: 'ISE',
    branches: ['CSE', 'ISE', 'AIML', 'Common'],
    semester: 4,
    subject: 'SQL & DBMS',
    level: 'Beginner',
    duration_hint: '8–10 hrs',
    description: 'Write fluent SELECT queries, multi-table JOINs, subqueries, aggregations, and normalized relational schemas.',
    filename: 'W3_SQL_Relational_DB_Notes.pdf',
    videos: [
      { id: '7S_tz1z_5bA', title: 'SQL Course for Beginners [Full Course]', channel: 'Programming with Mosh', duration: '3h 10m', timestamps: ['00:00 SELECT & WHERE', '01:02 INNER & OUTER JOIN', '02:05 Subqueries & Views'] },
      { id: 'HXV3zeQKqGY', title: 'SQL Tutorial - Full Database Course for Beginners', channel: 'freeCodeCamp.org', duration: '4h 20m', timestamps: ['00:00 Schema Design', '01:30 CRUD & Constraints', '03:10 ER Modeling & Triggers'] },
    ],
    pages: [
      { page: 1, heading: 'SQL Command Families & Constraints', text: 'SQL groups commands into DDL (CREATE, ALTER, DROP, TRUNCATE), DML (SELECT, INSERT, UPDATE, DELETE), DCL (GRANT, REVOKE), and TCL (COMMIT, ROLLBACK, SAVEPOINT). Core constraints enforce data integrity: PRIMARY KEY (unique + not null), FOREIGN KEY (referential integrity), UNIQUE, NOT NULL, CHECK, and DEFAULT.' },
      { page: 2, heading: 'Filtering, Aggregations & Grouping', text: 'Query execution order: FROM -> JOIN -> WHERE -> GROUP BY -> HAVING -> SELECT -> DISTINCT -> ORDER BY -> LIMIT. Use WHERE to filter raw rows and HAVING to filter grouped aggregates (COUNT, SUM, AVG, MIN, MAX). Use COALESCE(col, default) for NULL handling and LIKE/ILIKE for pattern matching.' },
      { page: 3, heading: 'JOINs, Subqueries & CTEs', text: 'INNER JOIN keeps matching rows in both tables. LEFT JOIN preserves all left-table rows with NULLs for unmatched right rows. RIGHT and FULL OUTER JOIN generalize this. Common Table Expressions (WITH cte AS (...)) break complex multi-step queries into readable blocks; EXISTS outperforms IN for large correlated checks.' },
      { page: 4, heading: 'Indexes, Normalization & ACID', text: 'B-Tree indexes speed up WHERE/JOIN/ORDER BY lookups while adding write overhead. Normalize schemas to 3NF/BCNF to remove insertion, update, and deletion anomalies. Relational transactions guarantee ACID: Atomicity, Consistency, Isolation (Read Committed / Serializable), and Durability.' },
    ],
  },
  {
    id: 'w3-python',
    slug: 'w3-python-data-backend',
    platform: 'W3Schools',
    title: 'Python Programming for Data & Backend',
    external_url: 'https://www.w3schools.com/python/',
    primary_branch: 'AIML',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 2,
    subject: 'Python Programming',
    level: 'Beginner',
    duration_hint: '10–14 hrs',
    description: 'Build strong foundations in Python syntax, data structures, OOP, file I/O, virtual environments, and scripting.',
    filename: 'W3_Python_Data_Backend_Notes.pdf',
    videos: [
      { id: 'rfscVS0vtbw', title: 'Learn Python - Full Course for Beginners [Tutorial]', channel: 'freeCodeCamp.org', duration: '4h 26m', timestamps: ['00:00 Variables & Strings', '01:24 Lists, Tuples & Dicts', '02:40 Loops & Functions', '03:45 Classes & Objects'] },
      { id: 'NWONeJKn6kc', title: 'Machine Learning Course for Beginners', channel: 'freeCodeCamp.org', duration: '9h 52m', timestamps: ['00:00 NumPy & Pandas Intro', '01:10 Data Prep in Python', '03:00 Supervised Models'] },
    ],
    pages: [
      { page: 1, heading: 'Python Core Types & Control Flow', text: 'Python is dynamically typed and indentation-delimited. Built-in collections: list (ordered, mutable), tuple (ordered, immutable), set (unique, unordered, O(1) lookup), and dict (key-value hash map). Use f-strings (f"{name}") for formatting and enumerate()/zip() for clean iteration.' },
      { page: 2, heading: 'Functions, Comprehensions & Modules', text: 'Functions support default parameters, *args, **kwargs, and type hints (def add(a: int, b: int) -> int:). List/dict comprehensions ([x*x for x in nums if x > 0]) provide concise transformations. Organize code with modules, packages, and virtual environments (python -m venv .venv).' },
      { page: 3, heading: 'Object-Oriented Python & Exceptions', text: 'Define classes with __init__, instance methods (self), @classmethod, @staticmethod, and @dataclass for lightweight DTOs. Use try / except SpecificError / else / finally for robust error handling, and context managers (with open(...) as f:) to guarantee file/socket cleanup.' },
      { page: 4, heading: 'Backend & Data Ecosystem Essentials', text: 'For backend APIs use FastAPI or Flask with Pydantic validation and JSON serialization. For data engineering and ML use NumPy (vectorized arrays), Pandas (DataFrames, groupby, merge), and Matplotlib/Seaborn. Avoid mutable default arguments (use None instead of []).' },
    ],
  },
  {
    id: 'w3-react',
    slug: 'w3-reactjs-frontend',
    platform: 'W3Schools',
    title: 'React.js Modern Frontend Development',
    external_url: 'https://www.w3schools.com/react/',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'AIML', 'Common'],
    semester: 5,
    subject: 'Frontend Frameworks',
    level: 'Intermediate',
    duration_hint: '10–12 hrs',
    description: 'Develop fast component-driven UIs with JSX, hooks, state management, routing, and API integration.',
    filename: 'W3_ReactJS_Frontend_Notes.pdf',
    videos: [
      { id: 'SqcY0GlETPk', title: 'React Tutorial for Beginners', channel: 'Programming with Mosh', duration: '1h 20m', timestamps: ['00:00 Components & JSX', '00:25 Props & State', '00:55 Building Interactive UI'] },
      { id: 'bMknfKXIFA8', title: "React Course - Beginner's Tutorial for React", channel: 'freeCodeCamp.org', duration: '11h 55m', timestamps: ['00:00 Static Pages', '03:10 Event Listeners & useState', '07:45 useEffect & API Calls'] },
    ],
    pages: [
      { page: 1, heading: 'Components, JSX & One-Way Data Flow', text: 'React renders UI as pure functions of state and props using JSX (compiled to React.createElement calls). Always pass unique stable key props when rendering lists (.map). Lift shared state up to the closest common parent component to keep single source of truth.' },
      { page: 2, heading: 'Essential Hooks: useState, useEffect, useMemo', text: 'useState manages local component state; always update arrays/objects immutably ({ ...prev, x }). useEffect synchronizes with external systems (API fetches, timers, listeners) — list all reactive dependencies and return a cleanup function. useMemo and useCallback memoize expensive values/callbacks when needed.' },
      { page: 3, heading: 'Context API, Forms & Client Routing', text: 'React Context shares auth, theme, or locale across deep trees without prop drilling. Controlled form inputs bind value and onChange to React state for live validation. React Router maps URL paths (<Route path="/student/courses" />) to page components with SPA history navigation.' },
      { page: 4, heading: 'Performance & Production Patterns', text: 'Keep effects focused and avoid stale closures by using functional updaters setCount(c => c + 1). Handle loading, empty, and error states explicitly for every async call. Code-split large routes via React.lazy() + Suspense and build optimized bundles with Vite.' },
    ],
  },
  {
    id: 'w3-dsa-basics',
    slug: 'w3-dsa-basics',
    platform: 'W3Schools',
    title: 'Data Structures & Algorithms (DSA) Basics',
    external_url: 'https://www.w3schools.com/dsa/',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 3,
    subject: 'Data Structures & Algorithms',
    level: 'Beginner',
    duration_hint: '12–15 hrs',
    description: 'Grasp Big-O analysis, arrays, linked lists, stacks, queues, trees, sorting, and searching visually.',
    filename: 'W3_DSA_Basics_Notes.pdf',
    videos: [
      { id: '8hly31xKli0', title: 'Algorithms and Data Structures Tutorial - Full Course', channel: 'freeCodeCamp.org', duration: '5h 22m', timestamps: ['00:00 Big-O & Linear Search', '01:25 Binary Search', '02:50 Linked Lists & Merge Sort'] },
      { id: 'RBSGKlAvoiM', title: 'Data Structures Easy to Advanced Course', channel: 'freeCodeCamp.org', duration: '8h 03m', timestamps: ['00:00 Arrays & Stacks', '02:15 Queues & Priority Queues', '04:40 Hash Tables & Trees'] },
    ],
    pages: [
      { page: 1, heading: 'Asymptotic Complexity & Big-O', text: 'Big-O measures worst-case growth rate of time/space with input size n: O(1) constant, O(log n) binary search, O(n) single scan, O(n log n) merge/heap sort, O(n^2) nested loops. Drop constant factors and lower-order terms when comparing algorithms.' },
      { page: 2, heading: 'Linear Structures: Arrays, Lists, Stacks & Queues', text: 'Arrays give O(1) random access and O(n) middle insertion. Linked Lists give O(1) head/known-node insert/delete but O(n) search. Stacks follow LIFO (DFS, undo, parentheses matching). Queues follow FIFO (BFS, task scheduling).' },
      { page: 3, heading: 'Searching & Sorting Algorithms', text: 'Binary Search halves sorted arrays in O(log n). Elementary sorts (Bubble, Selection, Insertion) run in O(n^2). Divide-and-conquer Merge Sort guarantees O(n log n) time and stability (O(n) extra space); Quick Sort averages O(n log n) in-place with randomized pivot selection.' },
      { page: 4, heading: 'Hash Tables, Trees & Problem Patterns', text: 'Hash tables map keys to array buckets for O(1) average lookup/insert (collision handling: chaining or open addressing). Binary Search Trees maintain left < node < right. Master core interview patterns: Two Pointers, Sliding Window, Fast/Slow Pointers, Prefix Sums, and BFS/DFS.' },
    ],
  },
  {
    id: 'w3-aws-essentials',
    slug: 'w3-aws-cloud-essentials',
    platform: 'W3Schools',
    title: 'Getting Started with AWS Cloud Essentials',
    external_url: 'https://www.w3schools.com/aws/',
    primary_branch: 'Common',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 6,
    subject: 'Cloud Computing',
    level: 'Beginner',
    duration_hint: '8–10 hrs',
    description: 'Understand cloud fundamentals, IAM, EC2, S3, Lambda, RDS, VPC basics, and the AWS Well-Architected Framework.',
    filename: 'W3_AWS_Cloud_Essentials_Notes.pdf',
    videos: [
      { id: 'SOTamWNgDKc', title: 'AWS Certified Cloud Practitioner Certification Course', channel: 'freeCodeCamp.org', duration: '14h', timestamps: ['00:00 Cloud Concepts', '02:00 IAM & Security', '04:30 EC2, Lambda & S3', '08:00 Databases & Pricing'] },
      { id: '3hLmDS179YE', title: 'AWS Certified Cloud Practitioner Training Full Course', channel: 'freeCodeCamp.org', duration: '4h', timestamps: ['00:00 Regions & AZs', '01:15 Compute & Storage', '02:45 Networking & VPC'] },
    ],
    pages: [
      { page: 1, heading: 'Cloud Computing Models & Global Infrastructure', text: 'Service models: IaaS (EC2, VPC), PaaS (Amplify, Elastic Beanstalk), SaaS (managed apps). AWS deploys across Regions (isolated geographic areas) containing multiple Availability Zones (AZs — independent power/networking) and Edge Locations for CloudFront CDN.' },
      { page: 2, heading: 'IAM & Shared Responsibility Model', text: 'AWS secures security OF the cloud (hardware, hypervisor, facilities). Customers secure security IN the cloud (IAM policies, OS patches, encryption, app code). Follow least-privilege IAM: never use root keys, enable MFA, prefer IAM Roles over long-lived static access keys.' },
      { page: 3, heading: 'Compute & Storage Services (EC2, Lambda, S3)', text: 'EC2 provides resizable virtual servers; AWS Lambda runs event-driven serverless code billed per ms. Amazon S3 offers 99.999999999% durability object storage with Block Public Access, SSE-S3/KMS encryption, lifecycle tiers (Standard -> IA -> Glacier), and presigned URLs for direct browser uploads.' },
      { page: 4, heading: 'Databases, Networking & Cost Control', text: 'RDS/Aurora manage relational SQL (PostgreSQL, MySQL) with backups & Multi-AZ failover; DynamoDB provides single-digit-ms NoSQL. VPC isolates subnets with Security Groups (stateful) and NACLs (stateless). Enable billing alerts and AWS Budgets to prevent surprise costs.' },
    ],
  },

  // =========================================================================
  // GeeksforGeeks (6 tracks)
  // =========================================================================
  {
    id: 'gfg-dsa-sde',
    slug: 'gfg-dsa-system-design-sde',
    platform: 'GeeksforGeeks',
    title: 'DSA & System Design — SDE Interview Prep',
    external_url: 'https://www.geeksforgeeks.org/courses',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'AIML'],
    semester: 6,
    subject: 'Interview Preparation',
    level: 'Advanced',
    duration_hint: '20–30 hrs',
    description: 'Crack coding and design rounds with graphs, DP, trees, greedy algorithms, and scalable architecture case studies.',
    filename: 'GFG_DSA_SystemDesign_SDE_Notes.pdf',
    videos: [
      { id: 'RBSGKlAvoiM', title: 'Data Structures Easy to Advanced Course', channel: 'freeCodeCamp.org', duration: '8h 03m', timestamps: ['00:00 Trees & Heaps', '03:20 Union-Find', '06:00 Fenwick & Segment Trees'] },
      { id: 'm8Icp_Cid5o', title: 'System Design for Beginners Course', channel: 'freeCodeCamp.org', duration: '2h', timestamps: ['00:00 High-Level Design', '00:45 Scaling & Databases', '01:25 Live Case Study'] },
    ],
    pages: [
      { page: 1, heading: 'Trees, Heaps & Graph Algorithms', text: 'Traversals: BFS (shortest unweighted path via queue), DFS (cycle detection, topological sort). Shortest weighted paths: Dijkstra (non-negative weights, O((V+E) log V) with min-heap), Bellman-Ford (negative edges). Minimum Spanning Tree: Kruskal (DSU) and Prim.' },
      { page: 2, heading: 'Dynamic Programming & Greedy Patterns', text: 'Apply DP when optimal substructure and overlapping subproblems exist. Follow 4 steps: define state dp[i], write transition recurrence, set base cases, pick memoization vs tabulation. Classics: 0/1 Knapsack, LCS, LIS (O(n log n)), Coin Change, Edit Distance, Matrix Chain.' },
      { page: 3, heading: 'SDE System Design Framework', text: 'Structure 45-min interviews: (1) Clarify functional & non-functional requirements, (2) Back-of-the-envelope QPS/storage estimates, (3) High-level diagram (Client -> LB -> API -> Cache -> DB -> Queue), (4) Deep dive bottlenecks (sharding, rate limiting, replication, consistency).' },
      { page: 4, heading: 'Trade-offs & High-Frequency Questions', text: 'CAP Theorem: under network partition (P), choose Consistency (CP) or Availability (AP). Know cache invalidation (Cache-Aside, Write-Through), consistent hashing, idempotent API keys, and backpressure with message queues (Kafka/SQS).' },
    ],
  },
  {
    id: 'gfg-mern',
    slug: 'gfg-mern-fullstack',
    platform: 'GeeksforGeeks',
    title: 'MERN Full-Stack Development (React, Node & MongoDB)',
    external_url: 'https://www.geeksforgeeks.org/courses',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'Common'],
    semester: 5,
    subject: 'Full-Stack Web',
    level: 'Intermediate',
    duration_hint: '16–22 hrs',
    description: 'Build end-to-end production apps with MongoDB, Express.js REST APIs, React UIs, JWT auth, and deployment.',
    filename: 'GFG_MERN_FullStack_Notes.pdf',
    videos: [
      { id: 'O3BUHwfHf84', title: 'MERN Stack Tutorial with Deployment – Beginner Course', channel: 'freeCodeCamp.org', duration: '2h', timestamps: ['00:00 Express & MongoDB Setup', '00:48 CRUD REST API', '01:25 React UI & Deployment'] },
      { id: '7CqJlxBYj-M', title: 'Learn the MERN Stack - Full Tutorial', channel: 'freeCodeCamp.org', duration: '1h 50m', timestamps: ['00:00 Atlas Setup', '00:35 Mongoose Models', '01:10 React Router & Axios'] },
    ],
    pages: [
      { page: 1, heading: 'MongoDB Document Modeling & Indexes', text: 'MongoDB stores flexible JSON-like BSON documents in collections. Embed related sub-documents for read-heavy 1:1/1:few data; reference ObjectIds for large 1:many/many:many relations. Add compound indexes aligned with query filter and sort order; avoid unbounded arrays.' },
      { page: 2, heading: 'Express.js Middleware & REST API Design', text: 'Express routes requests through ordered middleware (cors, express.json, auth guard, route handler, error handler). Use RESTful nouns (/api/courses, /api/courses/:id), proper HTTP status codes (200, 201, 204, 400, 401, 403, 404, 500), and input validation (Zod/Joi).' },
      { page: 3, heading: 'JWT Authentication & Security Hygiene', text: 'Hash passwords with bcrypt/argon2 (never plaintext). Issue short-lived signed JWTs on login; verify signature and expiry server-side on protected routes. Protect against NoSQL injection (sanitize operators like $gt/$where), XSS, CORS misconfiguration, and leaked .env secrets.' },
      { page: 4, heading: 'React Integration & Production Deployment', text: 'Proxy /api requests cleanly on the same origin to eliminate CORS friction. Handle loading spinners, optimistic UI updates, and 401 refresh flows. Deploy with health-check routes (/api/health), structured error logging, and environment-injected DB connection strings.' },
    ],
  },
  {
    id: 'gfg-java-backend',
    slug: 'gfg-java-backend-springboot',
    platform: 'GeeksforGeeks',
    title: 'Java Backend Engineering (Spring Boot & Microservices)',
    external_url: 'https://www.geeksforgeeks.org/courses',
    primary_branch: 'ISE',
    branches: ['CSE', 'ISE', 'Common'],
    semester: 5,
    subject: 'Java & Spring Boot',
    level: 'Intermediate',
    duration_hint: '16–20 hrs',
    description: 'Master Core Java, Dependency Injection, Spring Boot REST APIs, JPA/Hibernate, and microservice fundamentals.',
    filename: 'GFG_Java_Backend_SpringBoot_Notes.pdf',
    videos: [
      { id: 'A74TOX803D0', title: 'Java Programming for Beginners – Full Course', channel: 'freeCodeCamp.org', duration: '4h 11m', timestamps: ['00:00 Java Basics & JVM', '01:40 Arrays & Collections', '03:00 OOP & Inheritance'] },
      { id: 'vtPkZShrvXQ', title: 'Spring Boot Tutorial for Beginners (Java Framework)', channel: 'freeCodeCamp.org', duration: '1h 40m', timestamps: ['00:00 Project Setup', '00:25 Controller/Service/Repo', '01:05 PostgreSQL & JPA'] },
    ],
    pages: [
      { page: 1, heading: 'Core Java, JVM & Collections Framework', text: 'Java compiles bytecode executed by the JVM (JIT compilation + automatic Garbage Collection). Key Collections: ArrayList (dynamic array), HashMap (hash table, O(1) avg), TreeMap (sorted Red-Black tree), HashSet, and ArrayDeque. Always override equals() and hashCode() together.' },
      { page: 2, heading: 'Spring Boot Layered Architecture', text: 'Spring uses Inversion of Control (IoC) and constructor-based Dependency Injection. Standard layers: @RestController (HTTP mapping & validation), @Service (business logic & @Transactional), and @Repository (JpaRepository database access). Return DTOs instead of exposing raw entity models.' },
      { page: 3, heading: 'Spring Data JPA & Error Handling', text: 'Hibernate maps Java classes (@Entity, @Id, @ManyToOne) to SQL tables. Watch for the N+1 query problem — use JOIN FETCH or EntityGraphs when loading associations. Centralize exception handling with @RestControllerAdvice and @ExceptionHandler returning consistent JSON error bodies.' },
      { page: 4, heading: 'Microservices Essentials & Observability', text: 'Decompose monoliths by business domain with independent databases. Use API Gateways, circuit breakers (Resilience4j), idempotent REST/Kafka messaging, distributed trace IDs (Micrometer/OpenTelemetry), and Actuator /actuator/health probes for container orchestration.' },
    ],
  },
  {
    id: 'gfg-ds-ml-dl',
    slug: 'gfg-data-science-ml-dl',
    platform: 'GeeksforGeeks',
    title: 'Data Science, Machine Learning & Deep Learning',
    external_url: 'https://www.geeksforgeeks.org/courses',
    primary_branch: 'AIML',
    branches: ['AIML', 'CSE', 'ISE'],
    semester: 6,
    subject: 'Machine Learning & DL',
    level: 'Intermediate',
    duration_hint: '20–26 hrs',
    description: 'Learn EDA, classical ML algorithms, PyTorch deep learning, neural networks, backpropagation, and evaluation metrics.',
    filename: 'GFG_DataScience_ML_DL_Notes.pdf',
    videos: [
      { id: 'NWONeJKn6kc', title: 'Machine Learning Course for Beginners', channel: 'freeCodeCamp.org', duration: '9h 52m', timestamps: ['00:00 Supervised vs Unsupervised', '02:00 kNN, Naive Bayes & SVM', '05:30 Linear/Logistic Regression'] },
      { id: 'V_xro1bcAuA', title: 'PyTorch for Deep Learning & Machine Learning', channel: 'freeCodeCamp.org', duration: '25h', timestamps: ['00:00 Tensors & Autograd', '04:00 Neural Net Training Loop', '09:30 CNNs & Transfer Learning'] },
    ],
    pages: [
      { page: 1, heading: 'Data Preprocessing & Feature Engineering', text: 'Real datasets require handling missing values (mean/median/KNN imputation), encoding categoricals (One-Hot vs Ordinal), scaling numeric features (StandardScaler / MinMaxScaler — fit ONLY on train set to prevent data leakage), and stratified train/val/test splits.' },
      { page: 2, heading: 'Classical ML & Bias-Variance Trade-off', text: 'High bias underfits (too simple model); high variance overfits (memorizes noise). Regularization (L1 Lasso for sparsity, L2 Ridge for small weights), cross-validation, and ensembles (Random Forest bagging reduces variance; XGBoost/LightGBM boosting reduces bias) optimize generalization.' },
      { page: 3, heading: 'Deep Learning & Backpropagation', text: 'Deep networks stack linear layers + non-linear activations (ReLU, GELU, SiLU). Train with mini-batch SGD/AdamW minimizing loss (MSE for regression, Cross-Entropy for classification). Compute gradients via backpropagation; prevent overfitting with Dropout, Weight Decay, and Batch/LayerNorm.' },
      { page: 4, heading: 'Evaluation Metrics & Deployment', text: 'For imbalanced classification never rely on accuracy alone — report Precision, Recall, F1-score, and ROC-AUC / PR-AUC. For regression use RMSE, MAE, and R^2. Monitor production models for data drift and version datasets/weights cleanly.' },
    ],
  },
  {
    id: 'gfg-devops-cloud',
    slug: 'gfg-devops-docker-k8s',
    platform: 'GeeksforGeeks',
    title: 'DevOps & Cloud Engineering (AWS, Docker & Kubernetes)',
    external_url: 'https://www.geeksforgeeks.org/courses',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'Common'],
    semester: 7,
    subject: 'DevOps & Cloud',
    level: 'Intermediate',
    duration_hint: '14–18 hrs',
    description: 'Automate builds and container deployments using Dockerfiles, Compose, Kubernetes pods/services, and CI/CD pipelines.',
    filename: 'GFG_DevOps_Docker_K8s_Notes.pdf',
    videos: [
      { id: '3c-iBn73dDE', title: 'Docker Tutorial for Beginners [FULL COURSE in 3 Hours]', channel: 'TechWorld with Nana', duration: '2h 46m', timestamps: ['00:00 Containers vs VMs', '00:45 Images & Dockerfile', '01:55 Docker Compose & Volumes'] },
      { id: 'X48VuDVv0do', title: 'Kubernetes Tutorial for Beginners [FULL COURSE in 4 Hours]', channel: 'TechWorld with Nana', duration: '3h 56m', timestamps: ['00:00 Architecture & Pods', '01:15 Deployments & Services', '02:35 ConfigMaps & Ingress'] },
      { id: 'kTp5xUtcalw', title: 'Docker Containers and Kubernetes Fundamentals', channel: 'freeCodeCamp.org', duration: '5h 55m', timestamps: ['00:00 Containerizing Apps', '02:10 Orchestration Basics', '04:00 Cloud Production Rollouts'] },
    ],
    pages: [
      { page: 1, heading: 'Docker Containers, Images & Layers', text: 'Containers share the host OS kernel using Linux namespaces (isolation) and cgroups (CPU/RAM limits), making them faster and lighter than VMs. Build small secure images with multi-stage Dockerfiles, pinned base tags (node:22-alpine), .dockerignore, and non-root USER.' },
      { page: 2, heading: 'Kubernetes Architecture & Core Objects', text: 'Control Plane: API Server, etcd, Scheduler, Controller Manager. Worker Nodes run kubelet, container runtime, and kube-proxy. Core manifests: Pod (smallest unit), Deployment (declarative replica updates & rollbacks), Service (stable DNS/ClusterIP/LB), Ingress (HTTP routing), ConfigMap/Secret.' },
      { page: 3, heading: 'CI/CD Pipelines & Deployment Strategies', text: 'Continuous Integration runs lint, typecheck, unit tests, and image scans on every PR. Continuous Deployment rolls out safely using Rolling Updates, Blue/Green (instant switch), or Canary (gradual traffic shift). Always configure readinessProbe and livenessProbe.' },
      { page: 4, heading: 'Infrastructure as Code & Observability', text: 'Provision cloud resources declaratively with Terraform/CDK/Amplify instead of manual console clicks. Follow the 3 pillars of observability: structured JSON Logs, Metrics (CPU/latency/error-rate RED), and Distributed Traces. Store secrets in vaults/env secrets, never Git.' },
    ],
  },
  {
    id: 'gfg-placement-360',
    slug: 'gfg-placement-360-core-cs',
    platform: 'GeeksforGeeks',
    title: 'Placement 360 — Core CS Subjects (OS, DBMS, CN) & Aptitude',
    external_url: 'https://www.geeksforgeeks.org/courses',
    primary_branch: 'Common',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 6,
    subject: 'Core CS & Placement',
    level: 'Intermediate',
    duration_hint: '18–24 hrs',
    description: 'High-yield placement revision covering Operating Systems, DBMS, Computer Networks, and technical interview questions.',
    filename: 'GFG_Placement360_CoreCS_Notes.pdf',
    videos: [
      { id: 'yK1uBHPdp30', title: 'Operating Systems Course for Beginners', channel: 'freeCodeCamp.org', duration: '25h', timestamps: ['00:00 Processes & Threads', '03:10 CPU Scheduling', '08:00 Deadlocks & Virtual Memory'] },
      { id: 'fQbBPa0ADvs', title: 'Computer Networking Fundamentals Course', channel: 'freeCodeCamp.org', duration: '9h 24m', timestamps: ['00:00 OSI vs TCP/IP', '02:30 Subnetting & Routing', '05:45 TCP, UDP & DNS'] },
    ],
    pages: [
      { page: 1, heading: 'OS High-Yield Interview Topics', text: 'Process vs Thread (threads share address space/heap, own stack/registers). Four deadlock Coffman conditions: Mutual Exclusion, Hold & Wait, No Preemption, Circular Wait. Paging removes external fragmentation; TLB accelerates page table lookup; Thrashing occurs when working set > frames.' },
      { page: 2, heading: 'DBMS High-Yield Interview Topics', text: 'Normalization: 1NF (atomic), 2NF (no partial dependency), 3NF (no transitive dependency), BCNF (determinant is superkey). ACID properties, Isolation anomalies (dirty read, non-repeatable read, phantom read), clustered vs non-clustered B+Tree indexes, and JOIN outputs.' },
      { page: 3, heading: 'Computer Networks High-Yield Topics', text: 'TCP 3-way handshake (SYN, SYN-ACK, ACK) and congestion control (Slow Start, AIMD). UDP is connectionless/low-latency (DNS, VoIP). HTTP/1.1 vs HTTP/2 multiplexing vs HTTP/3 (QUIC/UDP). What happens when you type a URL: DNS -> TCP/TLS -> HTTP -> Render.' },
      { page: 4, heading: 'Quantitative & Technical Round Strategy', text: 'Focus aptitude prep on probability, permutations/combinations, time-speed-distance, ratios, and logical puzzles. In interviews: think aloud clearly, verify edge cases (empty input, duplicates, integer overflow), state time/space complexity before coding, and keep answers structured.' },
    ],
  },

  // =========================================================================
  // roadmap.sh (6 tracks)
  // =========================================================================
  {
    id: 'rm-system-design',
    slug: 'roadmap-system-design-foundations',
    platform: 'roadmap.sh',
    title: 'System Design Foundations (Scalability, Load Balancing & Distributed Systems)',
    external_url: 'https://roadmap.sh/packs',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'AIML'],
    semester: 6,
    subject: 'System Design',
    level: 'Intermediate',
    duration_hint: '10–14 hrs',
    description: 'Design resilient distributed backends using load balancers, caching, sharding, queues, and consensus basics.',
    filename: 'Roadmap_System_Design_Notes.pdf',
    videos: [
      { id: 'm8Icp_Cid5o', title: 'System Design for Beginners Course', channel: 'freeCodeCamp.org', duration: '2h', timestamps: ['00:00 Fault Tolerance', '00:40 Horizontal Scaling', '01:15 CDN & Caching'] },
      { id: 'iYM2zFP3Zn0', title: 'HTTP Crash Course & Exploration', channel: 'Traversy Media', duration: '43m', timestamps: ['00:00 Request/Response Cycle', '00:15 Status Codes & Headers', '00:30 HTTPS & REST'] },
    ],
    pages: [
      { page: 1, heading: 'Scalability: Vertical vs Horizontal', text: 'Vertical scaling (scale-up) adds CPU/RAM to one node — simple but hits hardware ceiling and creates single point of failure. Horizontal scaling (scale-out) adds stateless replicas behind a Load Balancer (Round Robin, Least Connections, Consistent Hashing) for fault tolerance and elasticity.' },
      { page: 2, heading: 'Caching Layers & CDNs', text: 'Cache static assets at CDN edges close to users. Use Redis/Memcached in front of databases (Cache-Aside pattern) with sensible TTLs to protect hot keys. Guard against cache stampedes (single-flight locking) and stale data (explicit invalidation on writes).' },
      { page: 3, heading: 'Database Scaling: Replication & Sharding', text: 'Read replicas offload SELECT traffic (primary handles writes; watch replication lag). Partitioning splits large tables horizontally (range, hash, or geo-based sharding) across nodes. Avoid cross-shard joins and hot partitions by choosing high-cardinality shard keys.' },
      { page: 4, heading: 'Async Queues, Rate Limiting & Reliability', text: 'Decouple slow work (emails, video transcoding, PDF parsing) with durable message queues and retry/DLQ policies. Protect APIs with Token Bucket or Sliding Window rate limiters. Measure reliability with SLIs, SLOs, SLAs, and design circuit breakers with exponential backoff.' },
    ],
  },
  {
    id: 'rm-linux-cli',
    slug: 'roadmap-linux-cli-mastery',
    platform: 'roadmap.sh',
    title: 'Linux & Command Line Mastery (Files, Permissions, Logs, Scripts & SSH)',
    external_url: 'https://roadmap.sh/packs',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'ECE', 'Common'],
    semester: 4,
    subject: 'Linux & Shell',
    level: 'Beginner',
    duration_hint: '8–12 hrs',
    description: 'Navigate Linux confidently: filesystem hierarchy, chmod/chown permissions, pipes, log debugging, bash scripts, and SSH.',
    filename: 'Roadmap_Linux_CLI_Notes.pdf',
    videos: [
      { id: 'sWbUDq4S6Y8', title: 'Introduction to Linux – Full Course for Beginners', channel: 'freeCodeCamp.org', duration: '6h 07m', timestamps: ['00:00 Filesystem & Navigation', '01:50 Permissions & Users', '03:40 Shell Scripting & Logs'] },
      { id: 'kTp5xUtcalw', title: 'Docker Containers and Kubernetes Fundamentals', channel: 'freeCodeCamp.org', duration: '5h 55m', timestamps: ['00:00 Linux Containers CLI', '00:55 Debugging Running Processes'] },
    ],
    pages: [
      { page: 1, heading: 'Linux Filesystem & Core Navigation', text: 'Key dirs: / (root), /etc (configs), /var/log (logs), /home (users), /bin & /usr/bin (binaries), /tmp (temp), /proc (kernel virtual stats). Daily commands: pwd, ls -la, cd, cp -r, mv, rm -rf (use carefully), mkdir -p, find, which, and man.' },
      { page: 2, heading: 'Permissions, Ownership & Processes', text: 'r=4, w=2, x=1 across owner/group/other (chmod 644 file, chmod 755 script, chown user:group path). Manage processes with ps aux, top/htop, kill -15/-9 PID, systemctl status|restart service, and check open ports with ss -tulpn.' },
      { page: 3, heading: 'Text Processing, Pipes & Log Debugging', text: 'Compose small tools via stdin/stdout pipes (|), redirects (> overwrite, >> append, 2>&1 stderr). Master grep -rn, tail -f /var/log/syslog, journalctl -u app -n 100, awk, sed, cut, sort | uniq -c, and wc -l to diagnose production issues fast.' },
      { page: 4, heading: 'Bash Scripting & Secure SSH', text: 'Start scripts with #!/usr/bin/env bash and set -euo pipefail. Use quotes around "$VAR", exit codes ($?), and cron for scheduled tasks. SSH authenticates securely with Ed25519 key pairs (ssh-keygen -t ed25519), ~/.ssh/config aliases, scp/rsync transfers, and port forwarding (-L).' },
    ],
  },
  {
    id: 'rm-how-llms-work',
    slug: 'roadmap-how-llms-work',
    platform: 'roadmap.sh',
    title: 'How LLMs Work (Prompts, Tokens, Embeddings & Inference)',
    external_url: 'https://roadmap.sh/packs',
    primary_branch: 'AIML',
    branches: ['AIML', 'CSE', 'ISE', 'Common'],
    semester: 5,
    subject: 'Generative AI & LLMs',
    level: 'Beginner',
    duration_hint: '6–8 hrs',
    description: 'Understand transformers, tokenization, embeddings, RAG grounding, temperature, and prompt engineering from first principles.',
    filename: 'Roadmap_How_LLMs_Work_Notes.pdf',
    videos: [
      { id: 'zjkBMFhNj_g', title: '[1hr Talk] Intro to Large Language Models', channel: 'Andrej Karpathy', duration: '1h', timestamps: ['00:00 What is an LLM?', '00:18 Pretraining vs Fine-Tuning', '00:40 Tool Use & Security'] },
      { id: 'wjZofJX0v4M', title: 'Transformers, the tech behind LLMs | Deep Learning Ch. 5', channel: '3Blue1Brown', duration: '27m', timestamps: ['00:00 Tokens & Embeddings', '00:11 Self-Attention Intuition', '00:21 Output Probabilities'] },
      { id: 'aircAruvnKk', title: 'But what is a neural network? | Deep learning chapter 1', channel: '3Blue1Brown', duration: '19m', timestamps: ['00:00 Neurons & Layers', '00:09 Weights & Biases', '00:15 Forward Pass'] },
    ],
    pages: [
      { page: 1, heading: 'Tokens, Embeddings & Context Windows', text: 'LLMs split text into subword tokens via BPE (Byte-Pair Encoding; ~4 chars per English token). Each token maps to a high-dimensional vector embedding encoding semantic similarity. The context window sets the max input + output tokens processed in one call (cost & latency scale with tokens).' },
      { page: 2, heading: 'Transformer Architecture & Self-Attention', text: 'Self-attention lets every token attend to relevant earlier tokens using Query (Q), Key (K), and Value (V) projections: Attention(Q,K,V) = softmax((QK^T)/sqrt(d_k))V. Multi-head attention captures syntactic and semantic relations in parallel; causal masking enforces left-to-right generation.' },
      { page: 3, heading: 'Training Stages & Sampling Parameters', text: 'Stage 1: Pretraining compresses huge text corpora via next-token prediction (Base Model). Stage 2: Supervised Fine-Tuning (SFT) + RLHF/DPO aligns it as a helpful assistant. At inference, temperature controls randomness (0 = deterministic, 0.7+ = creative), top_p limits nucleus sampling, and max_tokens caps cost.' },
      { page: 4, heading: 'RAG, Grounding & Prompt Engineering', text: 'Retrieval-Augmented Generation (RAG) retrieves only the top relevant document chunks and asks the LLM to answer strictly using those chunks with citations — preventing hallucinations and saving tokens. Use clear system instructions, compact context, structured JSON outputs, and response caching.' },
    ],
  },
  {
    id: 'rm-git-workflows',
    slug: 'roadmap-git-fundamentals',
    platform: 'roadmap.sh',
    title: 'Git Fundamentals & Team Workflows',
    external_url: 'https://roadmap.sh/packs',
    primary_branch: 'Common',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 2,
    subject: 'Version Control',
    level: 'Beginner',
    duration_hint: '4–6 hrs',
    description: 'Master Git internals, branching, pull requests, merge conflicts, interactive rebase, and clean team workflows.',
    filename: 'Roadmap_Git_Workflows_Notes.pdf',
    videos: [
      { id: 'RGOj5yH7evk', title: 'Git and GitHub for Beginners - Crash Course', channel: 'freeCodeCamp.org', duration: '1h 08m', timestamps: ['00:00 init/add/commit', '00:25 Branches & Merging', '00:48 PRs & Undo Changes'] },
      { id: 'hwP7WQkmECE', title: 'Git Explained in 100 Seconds', channel: 'Fireship', duration: '2m 15s', timestamps: ['00:00 Snapshots & DAG', '01:00 Branch & Commit Flow'] },
      { id: 'SWYqp7iY_Tc', title: 'Git & GitHub Crash Course For Beginners', channel: 'Traversy Media', duration: '32m', timestamps: ['00:00 Working Tree & Staging', '00:18 Remote Push/Pull'] },
    ],
    pages: [
      { page: 1, heading: 'Three Trees: Working, Staging, Repository', text: 'Git tracks snapshots across Working Directory -> Staging Area (git add) -> Local Repository (git commit) -> Remote (git push). Commits form a directed acyclic graph (DAG) identified by SHA hashes. Inspect history with git status, git diff, git log --oneline --graph.' },
      { page: 2, heading: 'Branching, Merging & Conflict Resolution', text: 'Branches are lightweight pointers to commits. Create feature branches (git switch -c feat/login), merge changes cleanly, and resolve conflicts by editing <<< === >>> markers, verifying tests, staging, and committing. Prefer rebase only on private local branches (never shared main).' },
      { page: 3, heading: 'Undoing Safely & Stashing', text: 'git stash / pop saves dirty edits temporarily. git restore <file> discards unstaged changes. On shared branches always use git revert <sha> (creates a new inverse commit) instead of git reset --hard + force push. git reflog recovers accidentally lost commits.' },
      { page: 4, heading: 'Team PR Hygiene & .gitignore', text: 'Keep PRs small, focused, and linked to issues. Write Conventional Commits (feat:, fix:, docs:, refactor:). Never commit secrets (.env), node_modules, build artifacts, or DB dumps — enforce them in .gitignore and enable branch protection checks on main.' },
    ],
  },
  {
    id: 'rm-node-cli',
    slug: 'roadmap-cli-apps-nodejs',
    platform: 'roadmap.sh',
    title: 'CLI Apps with Node.js',
    external_url: 'https://roadmap.sh/packs',
    primary_branch: 'CSE',
    branches: ['CSE', 'ISE', 'Common'],
    semester: 4,
    subject: 'Node.js & Tooling',
    level: 'Intermediate',
    duration_hint: '6–8 hrs',
    description: 'Build fast developer CLI tools with Node.js arguments, fs/streams, async pipelines, exit codes, and npm packaging.',
    filename: 'Roadmap_CLI_Apps_NodeJS_Notes.pdf',
    videos: [
      { id: 'Oe421EPjeBE', title: 'Node.js and Express.js - Full Course', channel: 'freeCodeCamp.org', duration: '8h 16m', timestamps: ['00:00 Node Runtime & CLI', '00:55 Built-in Modules (fs/path/os)', '02:00 Event Loop & Streams'] },
      { id: 'lfmg-EJ8gm4', title: 'JavaScript Full Course for free', channel: 'Bro Code', duration: '12h', timestamps: ['08:40 ES Modules & Async', '10:00 Error Handling & JSON'] },
    ],
    pages: [
      { page: 1, heading: 'Executable Scripts, Shebang & Arguments', text: 'Start Node CLI files with #!/usr/bin/env node and declare "bin": { "mycli": "./bin/cli.mjs" } in package.json. Parse flags using Node built-in util.parseArgs (Node 18.3+) or Commander/Yargs. Support --help, --version, and machine-friendly --json output.' },
      { page: 2, heading: 'Filesystem, Paths & Streams', text: 'Use node:fs/promises (readFile, writeFile, mkdir) for small files and createReadStream/createWriteStream + pipeline for multi-GB logs so RAM stays bounded. Always compose paths with node:path (path.join, path.resolve) for Windows/macOS/Linux compatibility.' },
      { page: 3, heading: 'Signals, Exit Codes & UX', text: 'Return exit code 0 on success and non-zero (1/2) on failure so CI/shell scripts can chain safely. Write progress/errors to stderr and primary data output to stdout for clean piping. Handle SIGINT (Ctrl+C) gracefully to delete temp files.' },
      { page: 4, heading: 'Child Processes, Env Config & Testing', text: 'Run external commands safely with execFile/spawn (array args, NEVER unescaped shell strings to avoid command injection). Validate required env vars upfront. Test CLI behavior with Node built-in node:test + assert spawning the binary against temp fixtures.' },
    ],
  },
  {
    id: 'rm-internet-fundamentals',
    slug: 'roadmap-internet-fundamentals',
    platform: 'roadmap.sh',
    title: 'Internet Fundamentals (DNS, HTTP/HTTPS, Browsers & Hosting)',
    external_url: 'https://roadmap.sh/packs',
    primary_branch: 'Common',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    semester: 3,
    subject: 'Internet & Web Protocols',
    level: 'Beginner',
    duration_hint: '6–8 hrs',
    description: 'Trace every millisecond from typing a URL to rendered pixels: DNS resolution, TLS, HTTP/2/3, browsers, and hosting.',
    filename: 'Roadmap_Internet_Fundamentals_Notes.pdf',
    videos: [
      { id: 'zN8YNNHcaZc', title: 'How does the internet work? (Full Course)', channel: 'freeCodeCamp.org', duration: '1h 12m', timestamps: ['00:00 Packets & IP Routing', '00:25 DNS & Domain Names', '00:48 Browsers & Hosting'] },
      { id: 'iYM2zFP3Zn0', title: 'HTTP Crash Course & Exploration', channel: 'Traversy Media', duration: '43m', timestamps: ['00:00 HTTP Methods & Headers', '00:20 Status Codes', '00:35 TLS & HTTPS'] },
      { id: 'fQbBPa0ADvs', title: 'Computer Networking Fundamentals Course', channel: 'freeCodeCamp.org', duration: '9h 24m', timestamps: ['00:00 IPv4/IPv6 & Routers', '04:00 TCP/UDP Transport'] },
    ],
    pages: [
      { page: 1, heading: 'DNS Resolution & Records', text: 'DNS translates human domains to IP addresses hierarchically: Browser/OS cache -> Recursive Resolver -> Root (.) -> TLD (.com/.app) -> Authoritative Name Server. Key records: A (IPv4), AAAA (IPv6), CNAME (alias), MX (mail), TXT (SPF/verification). TTL controls caching duration.' },
      { page: 2, heading: 'HTTP Methods, Status Codes & Headers', text: 'Idempotent methods: GET, HEAD, PUT, DELETE; non-idempotent: POST. Status families: 2xx Success (200/201/204), 3xx Redirect (301/302/304), 4xx Client Error (400/401/403/404/429), 5xx Server Error (500/502/503). Key headers: Authorization, Cache-Control, Content-Type, CORS.' },
      { page: 3, heading: 'TLS/HTTPS & Modern HTTP Versions', text: 'HTTPS wraps HTTP in TLS 1.3 encryption, guaranteeing confidentiality, integrity, and server identity via X.509 certificates signed by trusted CAs. HTTP/1.1 opens multiple connections; HTTP/2 multiplexes streams over 1 TCP connection; HTTP/3 runs over QUIC (UDP) reducing head-of-line blocking.' },
      { page: 4, heading: 'Browser Rendering & Web Hosting', text: 'Critical rendering path: parse HTML -> DOM, parse CSS -> CSSOM -> Render Tree -> Layout -> Paint -> Composite. Hosting options span static CDNs (SPA), serverless functions, managed Node SSR (Amplify Gen 3), and containers. Always enable gzip/Brotli, HTTP caching, and security headers.' },
    ],
  },
]

export function getTrackS3Key(track) {
  return `materials/${track.primary_branch}/${track.slug}/notes/${track.filename}`
}

export function findCuratedByKeyOrSlug(keyOrTitle) {
  if (!keyOrTitle || typeof keyOrTitle !== 'string') return null
  const needle = keyOrTitle.trim().toLowerCase()
  return (
    CURATED_TRACKS.find(
      (t) =>
        t.id.toLowerCase() === needle ||
        t.slug.toLowerCase() === needle ||
        t.filename.toLowerCase() === needle ||
        getTrackS3Key(t).toLowerCase() === needle ||
        t.title.toLowerCase() === needle ||
        needle.includes(t.filename.toLowerCase()),
    ) || null
  )
}

export function getCatalogManifest() {
  return CURATED_TRACKS.map(({ pages, ...meta }) => ({
    ...meta,
    s3_key: getTrackS3Key({ ...meta }),
    pdf_url: `/course-notes/${meta.filename}`,
    page_count: pages.length,
    is_verified: true,
  }))
}
