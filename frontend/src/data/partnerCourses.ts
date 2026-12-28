import type { Branch } from '../types'

export type PartnerPlatform = 'GeeksforGeeks' | 'W3Schools' | 'Coursera'

export interface PartnerCourse {
  id: string
  platform: PartnerPlatform
  title: string
  description: string
  url: string
  branches: Branch[]
  level: 'Beginner' | 'Intermediate' | 'Advanced'
  modules: number
  tag: string
}

export const PARTNER_COURSES: PartnerCourse[] = [
  // ---- GeeksforGeeks ----
  {
    id: 'gfg-dsa',
    platform: 'GeeksforGeeks',
    title: 'Data Structures & Algorithms',
    description: 'Complete self-paced DSA roadmap covering arrays, trees, graphs, sorting, hashing, and dynamic programming.',
    url: 'https://www.geeksforgeeks.org/dsa/dsa-tutorial-learn-data-structures-and-algorithms/',
    branches: ['CSE', 'ISE', 'AIML', 'Common'],
    level: 'Intermediate',
    modules: 12,
    tag: 'Core CS',
  },
  {
    id: 'gfg-os',
    platform: 'GeeksforGeeks',
    title: 'Operating Systems',
    description: 'Process scheduling, synchronization, deadlocks, memory management, paging, and UNIX system concepts.',
    url: 'https://www.geeksforgeeks.org/operating-systems/operating-systems/',
    branches: ['CSE', 'ISE'],
    level: 'Intermediate',
    modules: 8,
    tag: 'University Core',
  },
  {
    id: 'gfg-dbms',
    platform: 'GeeksforGeeks',
    title: 'Database Management Systems (DBMS)',
    description: 'ER modeling, relational algebra, normalization (1NF–BCNF), SQL joins, indexing, transactions, and ACID.',
    url: 'https://www.geeksforgeeks.org/dbms/dbms/',
    branches: ['CSE', 'ISE', 'AIML'],
    level: 'Intermediate',
    modules: 9,
    tag: 'University Core',
  },
  {
    id: 'gfg-cn',
    platform: 'GeeksforGeeks',
    title: 'Computer Networks',
    description: 'OSI & TCP/IP models, subnetting, routing algorithms, TCP/UDP congestion control, DNS, and DHCP.',
    url: 'https://www.geeksforgeeks.org/computer-networks/computer-network-tutorials/',
    branches: ['CSE', 'ISE', 'ECE'],
    level: 'Intermediate',
    modules: 8,
    tag: 'Networking',
  },
  {
    id: 'gfg-python-java',
    platform: 'GeeksforGeeks',
    title: 'Python & Java Programming',
    description: 'Foundational syntax, OOP, collections, exception handling, and interview coding practice in Python and Java.',
    url: 'https://www.geeksforgeeks.org/python/python-programming-language-tutorial/',
    branches: ['CSE', 'ISE', 'AIML', 'ECE', 'Common'],
    level: 'Beginner',
    modules: 10,
    tag: 'Programming',
  },

  // ---- W3Schools ----
  {
    id: 'w3-fullstack',
    platform: 'W3Schools',
    title: 'HTML/CSS/JavaScript Full Stack',
    description: 'Hands-on browser tutorials for modern semantic HTML5, responsive CSS, and ES6+ JavaScript.',
    url: 'https://www.w3schools.com/html/',
    branches: ['CSE', 'ISE', 'Common'],
    level: 'Beginner',
    modules: 10,
    tag: 'Web Dev',
  },
  {
    id: 'w3-sql',
    platform: 'W3Schools',
    title: 'SQL & Database Design',
    description: 'Interactive SQL queries covering SELECT, JOINs, GROUP BY, HAVING, subqueries, and schema constraints.',
    url: 'https://www.w3schools.com/sql/',
    branches: ['CSE', 'ISE', 'AIML', 'Common'],
    level: 'Beginner',
    modules: 6,
    tag: 'Databases',
  },
  {
    id: 'w3-react',
    platform: 'W3Schools',
    title: 'React.js',
    description: 'Learn components, props, hooks, state management, and routing with live try-it-yourself examples.',
    url: 'https://www.w3schools.com/react/',
    branches: ['CSE', 'ISE'],
    level: 'Intermediate',
    modules: 7,
    tag: 'Frontend',
  },
  {
    id: 'w3-cpp',
    platform: 'W3Schools',
    title: 'C/C++ Programming',
    description: 'Pointers, structs, memory layout, classes, STL containers, and competitive programming foundations.',
    url: 'https://www.w3schools.com/cpp/',
    branches: ['CSE', 'ECE', 'Common'],
    level: 'Beginner',
    modules: 8,
    tag: 'Systems',
  },
  {
    id: 'w3-analytics',
    platform: 'W3Schools',
    title: 'Data Analytics',
    description: 'Pandas, NumPy, data visualization, statistics, and practical exploratory data analysis workflows.',
    url: 'https://www.w3schools.com/datascience/',
    branches: ['AIML', 'CSE', 'ISE', 'Common'],
    level: 'Intermediate',
    modules: 7,
    tag: 'Analytics',
  },

  // ---- Coursera (Free Audit Tracks) ----
  {
    id: 'coursera-ml',
    platform: 'Coursera',
    title: 'Machine Learning Specialization',
    description: 'Free audit track covering supervised learning, neural networks, decision trees, and recommender systems.',
    url: 'https://www.coursera.org/specializations/machine-learning-introduction',
    branches: ['AIML', 'CSE', 'ISE'],
    level: 'Intermediate',
    modules: 12,
    tag: 'Free Audit',
  },
  {
    id: 'coursera-it-python',
    platform: 'Coursera',
    title: 'Google IT Automation with Python',
    description: 'Automate system tasks using Python, Git, debugging techniques, and cloud configuration management.',
    url: 'https://www.coursera.org/professional-certificates/google-it-automation',
    branches: ['CSE', 'ISE', 'Common'],
    level: 'Beginner',
    modules: 9,
    tag: 'Free Audit',
  },
  {
    id: 'coursera-cloud',
    platform: 'Coursera',
    title: 'Cloud Computing Basics',
    description: 'Understand virtualization, serverless compute, cloud storage, IAM security, and distributed architectures.',
    url: 'https://www.coursera.org/learn/cloud-computing-basics',
    branches: ['CSE', 'ISE', 'ECE', 'Common'],
    level: 'Beginner',
    modules: 6,
    tag: 'Free Audit',
  },
  {
    id: 'coursera-algorithms',
    platform: 'Coursera',
    title: 'Algorithms, Part I (Princeton)',
    description: 'Rigorous academic track on union-find, stacks/queues, sorting, balanced search trees, and hash tables.',
    url: 'https://www.coursera.org/learn/algorithms-part1',
    branches: ['CSE', 'ISE', 'AIML'],
    level: 'Advanced',
    modules: 11,
    tag: 'Free Audit',
  },
]
