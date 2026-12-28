/**
 * Pre-seeded Faculty Verified study notes (6 structured pages each) across core
 * engineering branches. Used by:
 *   - server/seed.mjs (writes downloadable 6-page PDFs into frontend/public/study-notes/)
 *   - server/index.mjs (/api/seed/materials, /api/tutor, /api/quizzes/generate)
 *   - Digital Library, AI Tutor, and Quiz Generator on first launch
 */

export const SEEDED_MATERIALS = [
  {
    id: 'seed-os-unix',
    slug: 'operating-systems-unix',
    title: 'Operating Systems & UNIX System Programming',
    branch: 'CSE',
    tags: ['CSE', 'ISE', 'Common'],
    semester: 4,
    subject: 'Operating Systems',
    category: 'Course Notes',
    filename: 'Operating_Systems_UNIX_Notes.pdf',
    s3_key: 'materials/CSE/core-os/module-1/Operating_Systems_UNIX_Notes.pdf',
    pdf_url: '/study-notes/Operating_Systems_UNIX_Notes.pdf',
    is_verified: true,
    uploader_role: 'teacher',
    uploader_name: 'Faculty Editorial Board',
    pages: [
      {
        page: 1,
        heading: 'OS Architecture & Process Lifecycle',
        text: `An Operating System (OS) acts as an intermediary between computer hardware and user applications. Core functions include process management, memory management, file system management, I/O control, and security enforcement.
System Call Interface: User programs transition from User Mode (restricted) to Kernel Mode (privileged) via software interrupts (traps) using system calls such as fork(), exec(), read(), write(), open(), and close().
Process States: A process moves through New -> Ready -> Running -> Waiting (Blocked) -> Terminated. Each process is represented in the kernel by a Process Control Block (PCB) storing PID, state, program counter, CPU registers, scheduling priority, memory limits, and open file descriptors.
Context Switching: Saving the state of the currently running process into its PCB and loading the saved state of the next scheduled process. Context switches introduce pure overhead; reducing unnecessary switches improves throughput.`,
      },
      {
        page: 2,
        heading: 'CPU Process Scheduling Algorithms',
        text: `Scheduling Criteria: CPU utilization (maximize), throughput (maximize), turnaround time (minimize = completion - arrival), waiting time (minimize = turnaround - burst), and response time (minimize).
FCFS (First-Come, First-Served): Non-preemptive FIFO queue. Simple to implement but suffers from the Convoy Effect when short jobs wait behind a long CPU-bound process.
SJF (Shortest Job First): Optimal for minimizing average waiting time. Preemptive version is SRTF (Shortest Remaining Time First). Risk of starvation for long jobs; requires burst time prediction via exponential averaging.
Round Robin (RR): Preemptive scheduling designed for time-sharing systems. Each process receives a fixed Time Quantum (q). Too large q degrades into FCFS; too small q causes excessive context switching overhead.
Priority Scheduling & MLFQ: Priority assigns ranks to jobs (use aging to prevent starvation). Multilevel Feedback Queue (MLFQ) dynamically moves interactive jobs to higher-priority queues and CPU-bound jobs to lower queues.`,
      },
      {
        page: 3,
        heading: 'UNIX File Descriptors, Inodes & Pipes',
        text: `File Descriptors (FDs): Every UNIX process starts with three standard FDs: 0 (stdin), 1 (stdout), and 2 (stderr). The open() system call returns the smallest available non-negative integer pointing to an entry in the System-Wide Open File Table, which references the file's Inode.
Inodes: Store file metadata (permissions, owner UID/GID, size, timestamps, link count, and direct/indirect data block pointers) but NOT the filename. Directory entries map filenames to inode numbers.
Hard Links vs Symbolic Links: A hard link points directly to the same inode number and increments the link count (cannot span filesystems or link directories). A symbolic (soft) link is a separate inode containing a path string and breaks if the target is removed.
IPC with Pipes & dup2(): Anonymous pipes pipe(fd) provide unidirectional byte streams between related processes (fd[0] read, fd[1] write). dup2(oldfd, newfd) redirects stdout/stdin for shell pipelines like ls | grep pdf.`,
      },
      {
        page: 4,
        heading: 'Process Synchronization & Deadlocks',
        text: `Critical Section Requirements: (1) Mutual Exclusion, (2) Progress, and (3) Bounded Waiting. Primitives include Mutex locks, Binary/Counting Semaphores (wait/P and signal/V), and Condition Variables.
Classic Synchronization Problems: Producer-Consumer (bounded buffer), Readers-Writers (concurrent reads, exclusive writes), and Dining Philosophers (avoid circular waiting by resource ordering).
Four Coffman Conditions for Deadlock: All four must hold simultaneously: (1) Mutual Exclusion, (2) Hold and Wait, (3) No Preemption, and (4) Circular Wait.
Deadlock Handling: Prevention breaks at least one Coffman condition. Avoidance uses Banker's Algorithm to check safe sequences before granting resources. Detection builds a Resource Allocation Graph (RAG) / Wait-For Graph and looks for cycles. Recovery terminates processes or preempts resources.`,
      },
      {
        page: 5,
        heading: 'Memory Management & Virtual Memory',
        text: `Contiguous Allocation: Fixed and dynamic partitioning suffer from internal/external fragmentation. Strategies: First-Fit (fast), Best-Fit (small leftover holes), Worst-Fit.
Paging: Splits logical memory into fixed-size Pages and physical memory into equal Frames, eliminating external fragmentation. Translation uses a Page Table; the TLB (Translation Lookaside Buffer) caches recent translations to keep Effective Access Time (EAT) low.
Demand Paging & Page Faults: Pages load only when accessed. A page fault triggers a trap to OS to fetch the page from disk swap. Thrashing happens when working set exceeds physical frames, causing constant swapping.
Page Replacement Algorithms: FIFO (suffers from Belady's Anomaly), Optimal (theoretical lower bound), LRU (Least Recently Used - approximates optimal via recency), and Clock (Second-Chance) used in real kernels.`,
      },
      {
        page: 6,
        heading: 'UNIX Signals, Fork/Exec & Exam Summary',
        text: `fork() and exec(): fork() duplicates the calling process (returns 0 to child, child PID to parent) using Copy-On-Write (COW). exec() replaces the current process image with a new program while keeping the PID and open FDs (unless FD_CLOEXEC is set).
Zombie & Orphan Processes: A Zombie has terminated but its exit status has not been collected by the parent via wait()/waitpid(). An Orphan's parent exited first; init/systemd (PID 1) adopts and reaps it.
Signals: Asynchronous notifications sent via kill(). SIGINT (Ctrl+C), SIGTERM (graceful stop), SIGKILL (cannot be caught or ignored), SIGCHLD (child stopped/exited), SIGSEGV (invalid memory access).
Key 10-Mark Exam Formulas:
- Turnaround Time = Completion Time - Arrival Time
- Waiting Time = Turnaround Time - Burst Time
- EAT = alpha * (TLB + Mem) + (1 - alpha) * (TLB + 2 * Mem)`,
      },
    ],
  },
  {
    id: 'seed-computer-networks',
    slug: 'computer-networks',
    title: 'Computer Networks',
    branch: 'CSE',
    tags: ['CSE', 'ISE', 'ECE'],
    semester: 5,
    subject: 'Computer Networks',
    category: 'Course Notes',
    filename: 'Computer_Networks_Notes.pdf',
    s3_key: 'materials/CSE/core-cn/module-1/Computer_Networks_Notes.pdf',
    pdf_url: '/study-notes/Computer_Networks_Notes.pdf',
    is_verified: true,
    uploader_role: 'teacher',
    uploader_name: 'Faculty Editorial Board',
    pages: [
      {
        page: 1,
        heading: 'OSI 7-Layer & TCP/IP Reference Models',
        text: `OSI Model (7 Layers): Physical (bits), Data Link (frames, MAC), Network (packets, IP), Transport (segments, TCP/UDP ports), Session (dialogs), Presentation (encoding, encryption, compression), Application (HTTP, DNS, SMTP, FTP).
TCP/IP Model (4 Layers): Link (Network Access), Internet (IP, ICMP, ARP), Transport (TCP, UDP), Application.
Encapsulation: Moving down the sender stack adds headers (PDU: Data -> Segment -> Packet -> Frame -> Bits). De-encapsulation strips headers moving up the receiver stack.
Key Devices: Repeater/Hub (Layer 1), Bridge/Switch (Layer 2 - forwards by MAC table), Router (Layer 3 - forwards by IP routing table), Gateway/Firewall (Layers 4-7).`,
      },
      {
        page: 2,
        heading: 'Data Link Layer, Error Control & MAC',
        text: `Framing Methods: Byte count, byte stuffing (escape flag), and bit stuffing (insert 0 after five consecutive 1s for HDLC flag 01111110).
Error Detection: Parity bit (1-bit errors), Checksum (used in IP/TCP/UDP), and CRC (Cyclic Redundancy Check via polynomial modulo-2 division, strong against burst errors).
Sliding Window ARQ: Stop-and-Wait (1 frame in flight), Go-Back-N (window N, discards out-of-order frames, retransmits whole window), Selective Repeat (buffers valid out-of-order frames, retransmits only damaged frames).
Medium Access Control: ALOHA (max efficiency 18.4% pure, 36.8% slotted), CSMA/CD (Ethernet collision detection with binary exponential backoff), and CSMA/CA (Wi-Fi collision avoidance using RTS/CTS).`,
      },
      {
        page: 3,
        heading: 'IPv4 Addressing, Subnetting & CIDR',
        text: `IPv4 Address: 32 bits written in dotted-decimal (e.g., 192.168.1.0/24). Classless Inter-Domain Routing (CIDR) replaces rigid classful boundaries with variable prefix lengths (/n).
Subnet Calculations: Number of subnets = 2^(borrowed bits). Usable host addresses per subnet = 2^(host bits) - 2 (reserving network address and broadcast address).
Private IP Ranges (RFC 1918): 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16. NAT (Network Address Translation) maps private LAN addresses to a public IP using port tracking.
ARP & ICMP: ARP resolves a known IPv4 address to a MAC address on the local LAN via broadcast. ICMP carries diagnostic messages (Echo Request/Reply for ping, Time Exceeded for traceroute).`,
      },
      {
        page: 4,
        heading: 'Routing Algorithms: Distance Vector vs Link State',
        text: `Distance Vector Routing (Bellman-Ford): Each router shares its entire distance table only with immediate neighbors periodically. Used by RIP (hop count limit 15). Suffers from Count-to-Infinity problem; mitigated by Split Horizon and Poison Reverse.
Link State Routing (Dijkstra): Each router floods Link State Packets (LSPs) describing its neighbors and costs to ALL routers, builds an identical topology graph, and runs Dijkstra's shortest-path algorithm. Used by OSPF (fast convergence, no count-to-infinity).
Path Vector Routing (BGP): Inter-domain routing between Autonomous Systems (AS). Exchanges full AS paths to prevent routing loops and apply routing policies.`,
      },
      {
        page: 5,
        heading: 'Transport Layer: TCP vs UDP & Congestion Control',
        text: `UDP (User Datagram Protocol): Connectionless, lightweight (8-byte header), no ordering, no retransmission. Ideal for DNS queries, VoIP, video streaming, and gaming.
TCP (Transmission Control Protocol): Connection-oriented, reliable byte stream (20-byte header), ordered delivery, error recovery, flow control (advertised receiver window rwnd), and congestion control.
TCP 3-Way Handshake: Client sends SYN (seq=x) -> Server replies SYN-ACK (seq=y, ack=x+1) -> Client sends ACK (ack=y+1). Connection teardown uses FIN/ACK.
TCP Congestion Control (AIMD): Slow Start doubles cwnd per RTT until ssthresh -> Congestion Avoidance increments cwnd linearly (+1 MSS/RTT) -> On 3 duplicate ACKs: Fast Retransmit & Fast Recovery (cwnd halved). On timeout: cwnd resets to 1 MSS.`,
      },
      {
        page: 6,
        heading: 'Application Layer: DNS, DHCP & HTTP',
        text: `DNS (Domain Name System, Port 53): Translates human-readable domain names to IP addresses via a hierarchy: Root -> TLD (.com, .edu, .in) -> Authoritative name server. Supports recursive (client to resolver) and iterative (resolver to hierarchy) queries. Key records: A (IPv4), AAAA (IPv6), CNAME (alias), MX (mail), NS (name server).
DHCP (Dynamic Host Configuration Protocol, Ports 67/68): Automatically assigns IP, subnet mask, default gateway, and DNS via the 4-step DORA process: Discover -> Offer -> Request -> Acknowledge.
HTTP/HTTPS: Stateless request-response protocol (Port 80 HTTP, Port 443 HTTPS over TLS). HTTP/1.1 adds persistent connections; HTTP/2 introduces binary framing and multiplexing; HTTP/3 runs over QUIC (UDP).`,
      },
    ],
  },
  {
    id: 'seed-dbms',
    slug: 'dbms',
    title: 'Database Management Systems (DBMS)',
    branch: 'ISE',
    tags: ['ISE', 'CSE', 'AIML'],
    semester: 4,
    subject: 'DBMS',
    category: 'Course Notes',
    filename: 'DBMS_Complete_Study_Notes.pdf',
    s3_key: 'materials/ISE/core-dbms/module-1/DBMS_Complete_Study_Notes.pdf',
    pdf_url: '/study-notes/DBMS_Complete_Study_Notes.pdf',
    is_verified: true,
    uploader_role: 'teacher',
    uploader_name: 'Faculty Editorial Board',
    pages: [
      {
        page: 1,
        heading: 'DBMS Architecture & ER Modeling',
        text: `Three-Schema Architecture: External Level (user views), Conceptual Level (logical structure, entities, constraints), and Internal Level (physical storage, indexes). Supports logical and physical data independence.
ER Model Concepts: Entities (strong vs weak), Attributes (simple, composite, multivalued, derived), Relationships with cardinality ratios (1:1, 1:N, M:N), and participation constraints (total vs partial).
Keys: Superkey (uniquely identifies tuple), Candidate Key (minimal superkey), Primary Key (chosen candidate key, NOT NULL), Foreign Key (references PK of another table to maintain referential integrity).`,
      },
      {
        page: 2,
        heading: 'Relational Algebra & Integrity Constraints',
        text: `Core Operators: Selection (sigma - filters rows), Projection (pi - picks columns, removes duplicates), Union (U), Set Difference (-), Cartesian Product (X), and Rename (rho).
Join Operators: Theta Join, Equi-Join, Natural Join (joins on common column names and eliminates duplicate column), Left/Right/Full Outer Joins (preserve unmatched tuples with NULLs).
Integrity Rules: Domain constraint (valid data types/ranges), Entity integrity (PK cannot contain NULL), Referential integrity (FK value must exist in parent PK or be NULL; actions: ON DELETE CASCADE / SET NULL / RESTRICT).`,
      },
      {
        page: 3,
        heading: 'Normalization: 1NF, 2NF, 3NF & BCNF',
        text: `Functional Dependency (X -> Y): For any two tuples with equal X values, their Y values must be equal. Armstrong's Axioms: Reflexivity, Augmentation, Transitivity.
1NF (First Normal Form): All attribute values must be atomic (no repeating groups or nested arrays).
2NF (Second Normal Form): Must be in 1NF and contain NO partial dependencies (every non-prime attribute must depend on the ENTIRE candidate key).
3NF (Third Normal Form): Must be in 2NF and contain NO transitive dependencies (for every non-trivial X -> A, either X is a superkey OR A is a prime attribute).
BCNF (Boyce-Codd Normal Form): Stricter than 3NF — for every non-trivial X -> A, X MUST be a superkey. Always lossless-join achievable, though occasionally not dependency-preserving.`,
      },
      {
        page: 4,
        heading: 'SQL Joins, Subqueries & Indexing',
        text: `SQL Join Types: INNER JOIN returns only matching rows. LEFT JOIN returns all left rows + matches. RIGHT JOIN returns all right rows + matches. FULL OUTER JOIN returns all rows from both tables. SELF JOIN joins a table with itself (e.g., employee-manager).
Execution Order of SQL: FROM/JOIN -> WHERE -> GROUP BY -> HAVING -> SELECT -> DISTINCT -> ORDER BY -> LIMIT. Remember: WHERE filters rows before grouping; HAVING filters groups after aggregation.
Indexing: B+ Trees keep keys sorted in balanced leaf nodes linked sequentially, enabling O(log n) point lookups and fast range scans. Hash indexes give O(1) equality lookups only. Avoid over-indexing write-heavy tables because every INSERT/UPDATE maintains all indexes.`,
      },
      {
        page: 5,
        heading: 'Transactions & ACID Properties',
        text: `Transaction States: Active -> Partially Committed -> Committed (durable) OR Failed -> Aborted (rolled back).
ACID Properties:
- Atomicity: All-or-nothing execution (enforced via undo logs).
- Consistency: Database moves from one valid constraint-satisfying state to another.
- Isolation: Concurrent transactions execute as if serial (enforced via locks/MVCC).
- Durability: Once committed, changes survive power loss or crashes (enforced via Write-Ahead Logging / WAL).
Concurrency Anomalies: Dirty Read (reading uncommitted data), Non-Repeatable Read (same query returns different value), Phantom Read (new matching rows appear), and Lost Update.`,
      },
      {
        page: 6,
        heading: 'Concurrency Control & Recovery (2PL & ARIES)',
        text: `Conflict Serializability: A schedule is conflict-serializable iff its Precedence Graph has NO cycles.
Two-Phase Locking (2PL): Growing phase acquires locks (Shared S / Exclusive X) without releasing; Shrinking phase releases locks without acquiring. Strict 2PL holds all exclusive locks until commit/abort, preventing cascading rollbacks.
MVCC (Multi-Version Concurrency Control): Readers never block writers and writers never block readers by reading a consistent snapshot timestamp (used by PostgreSQL).
SQL Isolation Levels (weakest -> strongest): READ UNCOMMITTED -> READ COMMITTED (PostgreSQL default) -> REPEATABLE READ -> SERIALIZABLE.
Crash Recovery (WAL / ARIES): Analysis (find dirty pages & active transactions) -> Redo (replay committed/logged changes) -> Undo (roll back uncommitted transactions).`,
      },
    ],
  },
  {
    id: 'seed-dsa',
    slug: 'data-structures-algorithms',
    title: 'Data Structures & Algorithms',
    branch: 'CSE',
    tags: ['CSE', 'ISE', 'AIML', 'Common'],
    semester: 3,
    subject: 'Data Structures & Algorithms',
    category: 'Reference Books',
    filename: 'DSA_Master_Notes.pdf',
    s3_key: 'materials/CSE/core-dsa/module-1/DSA_Master_Notes.pdf',
    pdf_url: '/study-notes/DSA_Master_Notes.pdf',
    is_verified: true,
    uploader_role: 'teacher',
    uploader_name: 'Faculty Editorial Board',
    pages: [
      {
        page: 1,
        heading: 'Asymptotic Analysis & Linear Structures',
        text: `Complexity Notations: Big-O (upper bound), Omega (lower bound), Theta (tight bound). Growth order: O(1) < O(log n) < O(n) < O(n log n) < O(n^2) < O(2^n) < O(n!).
Arrays vs Linked Lists: Arrays offer O(1) random access and great cache locality but O(n) middle insert/delete. Linked lists allow O(1) insertion/deletion given node pointer but O(n) indexing.
Stacks (LIFO): Used for function call frames, recursion, DFS, balanced parentheses, and postfix evaluation. Queues (FIFO): Used for BFS, task scheduling, and circular buffers. Monotonic stack solves Next Greater Element in O(n).`,
      },
      {
        page: 2,
        heading: 'Trees, BST & Self-Balancing AVL Trees',
        text: `Tree Traversals: Inorder (Left-Root-Right -> sorted order in BST), Preorder (Root-Left-Right), Postorder (Left-Right-Root -> deletion), Level-Order (BFS with Queue).
Binary Search Tree (BST): Left subtree keys < Node < Right subtree keys. Average search/insert/delete is O(log n), but degrades to O(n) on skewed sorted insertions.
AVL Trees: Strictly balanced BST where Balance Factor = height(left) - height(right) is in {-1, 0, +1}. Restored using four O(1) rotations: LL (right rotate), RR (left rotate), LR (left then right), RL (right then left).
Heaps (Priority Queue): Complete binary tree stored in an array. Insert and extract-min/max run in O(log n); build-heap runs in O(n).`,
      },
      {
        page: 3,
        heading: 'Graphs: BFS, DFS & Shortest Paths',
        text: `Representations: Adjacency List uses O(V + E) space (best for sparse graphs). Adjacency Matrix uses O(V^2) space (O(1) edge check).
BFS (Queue, O(V+E)): Finds shortest path in unweighted graphs and checks bipartiteness.
DFS (Stack/Recursion, O(V+E)): Detects cycles, finds connected components, topological sort (DAGs), and strongly connected components (Tarjan's / Kosaraju's).
Shortest Paths: Dijkstra's algorithm (O((V+E) log V) with min-heap) handles non-negative weights. Bellman-Ford (O(VE)) handles negative weights and detects negative cycles. Floyd-Warshall (O(V^3)) computes all-pairs shortest paths.
Minimum Spanning Tree (MST): Kruskal's (sort edges + Union-Find Disjoint Set) and Prim's (min-heap growing from a start vertex).`,
      },
      {
        page: 4,
        heading: 'Sorting Algorithms & Time/Space Comparison',
        text: `Comparison Sorts:
- Bubble / Selection / Insertion: O(n^2) worst; Insertion is O(n) on nearly sorted inputs and stable.
- Merge Sort: Divide-and-conquer, guaranteed O(n log n) worst/avg/best, STABLE, O(n) extra space.
- Quick Sort: Average O(n log n), worst O(n^2) (avoid via random/median-of-3 pivot), in-place O(log n) stack, unstable.
- Heap Sort: Guaranteed O(n log n), O(1) extra space, unstable.
Non-Comparison Sorts: Counting Sort O(n + k), Radix Sort O(d(n + k)), Bucket Sort. Break the Omega(n log n) comparison lower bound when keys are bounded integers.`,
      },
      {
        page: 5,
        heading: 'Hashing, Collision Resolution & Sliding Window',
        text: `Hash Tables: Average O(1) insert, search, delete with a good uniform hash function and Load Factor alpha = n / m kept low (< 0.75).
Collision Resolution: Separate Chaining (linked lists/trees per bucket) vs Open Addressing (Linear Probing - primary clustering; Quadratic Probing; Double Hashing - best distribution).
Two Pointers & Sliding Window: Reduce nested O(n^2) array/string scans to O(n) by expanding/shrinking a window [l, r] while tracking frequencies or sums.
Binary Search on Answer: Whenever a predicate is monotonic (false...false, true...true), binary search finds the minimum feasible value in O(log(range) * check).`,
      },
      {
        page: 6,
        heading: 'Dynamic Programming Patterns & Exam Checklist',
        text: `When to Use DP: (1) Optimal Substructure (optimal solution combines optimal subproblem solutions) and (2) Overlapping Subproblems.
Top-Down (Memoization) vs Bottom-Up (Tabulation): Memoization caches recursive results; Tabulation fills an iterative table avoiding recursion stack overhead.
Core DP Families:
- 1D Linear: Fibonacci, Climbing Stairs, House Robber, Coin Change.
- Knapsack (0/1 & Unbounded): dp[i][w] = max(skip, val[i] + dp[i-1][w-wt[i]]).
- Strings: Longest Common Subsequence (LCS) and Edit Distance in O(nm).
- LIS (Longest Increasing Subsequence): O(n^2) DP or O(n log n) patience sorting.`,
      },
    ],
  },
  {
    id: 'seed-ml-ai',
    slug: 'ml-ai-fundamentals',
    title: 'Machine Learning & AI Fundamentals',
    branch: 'AIML',
    tags: ['AIML', 'CSE', 'ISE', 'Common'],
    semester: 5,
    subject: 'Machine Learning',
    category: 'Exam Prep',
    filename: 'ML_AI_Fundamentals_Notes.pdf',
    s3_key: 'materials/AIML/core-ml/module-1/ML_AI_Fundamentals_Notes.pdf',
    pdf_url: '/study-notes/ML_AI_Fundamentals_Notes.pdf',
    is_verified: true,
    uploader_role: 'teacher',
    uploader_name: 'Faculty Editorial Board',
    pages: [
      {
        page: 1,
        heading: 'Learning Paradigms & Bias-Variance Tradeoff',
        text: `ML Paradigms: Supervised Learning (labeled pairs (x, y) for regression/classification), Unsupervised Learning (unlabeled data: clustering, dimensionality reduction), and Reinforcement Learning (agent maximizes cumulative reward via actions in an environment).
Train / Validation / Test Split: Train fits parameters, Validation tunes hyperparameters, Test measures final unbiased generalization. K-Fold Cross-Validation reduces split variance on small datasets.
Bias-Variance Tradeoff: High Bias -> Underfitting (too simple, poor train & test scores). High Variance -> Overfitting (memorizes noise, high train score, poor test score). Total Error = Bias^2 + Variance + Irreducible Noise.`,
      },
      {
        page: 2,
        heading: 'Linear & Logistic Regression, Regularization',
        text: `Linear Regression: Predicts continuous target y = w^T x + b by minimizing Mean Squared Error (MSE). Solved analytically via Normal Equation or iteratively via Gradient Descent: w := w - alpha * grad(L).
Logistic Regression: Binary classification using Sigmoid sigma(z) = 1 / (1 + e^-z) outputting probabilities in (0, 1). Optimized using Binary Cross-Entropy (Log Loss).
Regularization:
- L2 (Ridge): Adds lambda * ||w||^2, shrinks weights smoothly toward zero (reduces variance).
- L1 (Lasso): Adds lambda * ||w||_1, drives weak weights to EXACT zero (performs automatic feature selection).
- Elastic Net combines L1 + L2 penalties.`,
      },
      {
        page: 3,
        heading: 'Decision Trees, Ensembles & SVM',
        text: `Decision Trees: Recursively split features maximizing Information Gain (Entropy reduction) or minimizing Gini Impurity. Prune depth to avoid overfitting.
Bagging (Random Forest): Trains many deep trees on bootstrapped subsets + random feature subsets and averages/votes -> dramatically reduces VARIANCE.
Boosting (XGBoost / Gradient Boosting / AdaBoost): Trains shallow trees sequentially where each tree corrects previous residual errors -> dramatically reduces BIAS.
Support Vector Machine (SVM): Finds the maximum-margin hyperplane separating classes. Kernel Trick (RBF, Polynomial) projects non-linearly separable data into higher dimensions implicitly.`,
      },
      {
        page: 4,
        heading: 'Neural Networks & Backpropagation',
        text: `Perceptron & MLP: Layers compute z = Wx + b followed by a non-linear activation a = f(z). Without non-linear activations, stacked layers collapse to a single linear map.
Common Activations: ReLU max(0, z) (fast, mitigates vanishing gradient), GELU (Transformers), Sigmoid (binary output), Softmax (multiclass probability distribution summing to 1).
Backpropagation: Applies the chain rule backwards from output loss to compute gradients for every weight. Optimizers: SGD + Momentum, RMSProp, Adam (adaptive first & second moment estimates).
Overfitting Controls: Dropout, Batch/Layer Normalization, Weight Decay, Data Augmentation, and Early Stopping.`,
      },
      {
        page: 5,
        heading: 'Unsupervised Learning: K-Means & PCA',
        text: `K-Means Clustering: Alternates assigning points to the nearest centroid and updating centroids to cluster means. Choose k using the Elbow Method or Silhouette Score. Sensitive to initialization (use K-Means++).
Hierarchical Clustering: Builds a dendrogram (Agglomerative bottom-up or Divisive top-down); no need to pre-specify k.
PCA (Principal Component Analysis): Orthogonal linear projection onto top eigenvectors of the covariance matrix ordered by largest eigenvalues (maximum explained variance). Always standardize features (zero mean, unit variance) before PCA.`,
      },
      {
        page: 6,
        heading: 'Evaluation Metrics & LLM Basics',
        text: `Classification Metrics (Confusion Matrix: TP, TN, FP, FN):
- Accuracy = (TP + TN) / Total (misleading on imbalanced data!)
- Precision = TP / (TP + FP) (how many predicted positives are truly positive)
- Recall = TP / (TP + FN) (how many actual positives were caught)
- F1-Score = 2 * (Precision * Recall) / (Precision + Recall)
- ROC-AUC measures ranking quality across all classification thresholds.
Regression Metrics: MAE (robust to outliers), MSE/RMSE (penalizes large errors), R^2 (explained variance).
RAG & Token Efficiency: Retrieval-Augmented Generation (RAG) fetches only the top-k relevant document chunks and passes them as grounded context to an LLM to reduce hallucinations, cite exact sources, and stay well within token budgets.`,
      },
    ],
  },
]

export function findSeededByKeyOrSlug(identifier) {
  if (!identifier) return null
  const needle = String(identifier).trim().toLowerCase()
  return (
    SEEDED_MATERIALS.find(
      (m) =>
        m.id.toLowerCase() === needle ||
        m.slug.toLowerCase() === needle ||
        m.s3_key.toLowerCase() === needle ||
        m.filename.toLowerCase() === needle ||
        m.title.toLowerCase() === needle,
    ) ?? null
  )
}
