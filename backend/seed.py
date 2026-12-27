"""Seed LearnSphere AI with initial accounts, sample curriculum, and realistic activity.

Run from the backend directory:

    python seed.py            # idempotent: skips anything that already exists
    python seed.py --reset    # drop every table first, then seed from scratch

Seeded accounts (all use the password shown next to them):

    admin@learnsphere.ai    Admin123!
    teacher@learnsphere.ai  Teacher123!
    student@learnsphere.ai  Student123!
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import timedelta

from sqlalchemy import select

from auth import hash_password
from database import Base, SessionLocal, engine, ensure_storage
from models import (
    Course,
    Enrollment,
    Lesson,
    LessonProgress,
    Module,
    Quiz,
    QuizAttempt,
    QuizQuestion,
    StudyLog,
    User,
    utcnow,
)

ACCOUNTS = [
    ("admin@learnsphere.ai", "Admin123!", "Aarav Mehta", "admin"),
    ("teacher@learnsphere.ai", "Teacher123!", "Dr. Priya Raman", "teacher"),
    ("student@learnsphere.ai", "Student123!", "Rohan Iyer", "student"),
    ("ananya@learnsphere.ai", "Student123!", "Ananya Deshpande", "student"),
    ("kabir@learnsphere.ai", "Student123!", "Kabir Nair", "student"),
]

COURSES = [
    {
        "title": "Foundations of Machine Learning",
        "subject": "Computer Science",
        "description": (
            "A first course in supervised learning. Build intuition for how models learn from data, "
            "from linear regression and gradient descent through classification and rigorous evaluation."
        ),
        "published": True,
        "modules": [
            {
                "title": "Linear Models",
                "description": "Fit a line to data and understand how optimization finds it.",
                "lessons": [
                    (
                        "What Is Machine Learning?",
                        12,
                        """## Learning from data

Machine learning is the practice of building programs whose behaviour is learned from examples rather than written by hand. Instead of encoding rules directly, we choose a model family with adjustable parameters and let an optimization procedure tune those parameters to fit observed data.

A supervised learning problem gives us a dataset of input–output pairs. The input is a feature vector `x` and the output is a target `y`. The goal is a function `f(x)` that predicts `y` well on data the model has never seen.

### Three ingredients

- **A model family** — the set of functions the algorithm may choose from, such as all lines or all decision trees up to some depth.
- **A loss function** — a number that measures how badly a candidate model fits the training data.
- **An optimizer** — the procedure that searches for the parameters minimizing that loss.

### Generalization is the real objective

A model that memorizes the training set is not useful. What matters is performance on new, unseen examples, called *generalization*. Every design decision in machine learning — how much data to collect, how complex a model to choose, how to regularize — is ultimately about improving generalization without paying too much for it.
""",
                    ),
                    (
                        "Linear Regression",
                        15,
                        """## Predicting a continuous value

Linear regression models the target as a weighted sum of the input features plus an intercept:

`y_hat = w_1 x_1 + w_2 x_2 + ... + w_d x_d + b`

The parameters `w` (weights) and `b` (bias) are chosen to minimize the mean squared error between predictions and the true targets.

### The squared error loss

For `n` training examples the mean squared error is the average of `(y_i - y_hat_i)^2`. Squaring does two things: it makes every error non-negative, and it penalizes large errors much more than small ones. That is why a single wild outlier can pull the fitted line toward itself.

### A closed-form solution

Because the squared error is a quadratic function of the weights, it has a single global minimum. Setting the gradient to zero yields the *normal equations*:

`w = (X^T X)^(-1) X^T y`

In practice we rarely invert `X^T X` directly. It is expensive for many features and numerically unstable when features are correlated. Iterative methods such as gradient descent scale better and generalize to models where no closed form exists.
""",
                    ),
                    (
                        "Gradient Descent",
                        14,
                        """## Walking downhill on the loss surface

Gradient descent is the workhorse optimizer of machine learning. It repeatedly takes a small step in the direction that decreases the loss the most — the negative gradient.

`w <- w - learning_rate * gradient_of_loss(w)`

### The learning rate

The learning rate controls step size. Too small and training crawls; too large and the parameters bounce around or diverge. A common starting point is `0.01` for batch gradient descent and `0.001` for stochastic variants.

### Batch, stochastic, and mini-batch

- **Batch gradient descent** computes the gradient over the entire dataset before each step. Accurate but slow on large data.
- **Stochastic gradient descent (SGD)** updates after every single example. Noisy but fast, and the noise can help escape shallow regions.
- **Mini-batch gradient descent** averages over a small group such as 32 or 64 examples. It is the standard compromise and maps well onto vectorized hardware.

### When to stop

Track a validation loss while training. When it stops improving while training loss keeps falling, the model is beginning to overfit, and it is time to stop or add regularization.
""",
                    ),
                ],
            },
            {
                "title": "Classification",
                "description": "Turn linear models into class predictors and understand decision boundaries.",
                "lessons": [
                    (
                        "Logistic Regression",
                        14,
                        """## From scores to probabilities

Classification predicts a discrete label. Logistic regression takes the same linear score `z = w·x + b` and passes it through the logistic (sigmoid) function:

`p = 1 / (1 + exp(-z))`

The result is a probability between 0 and 1. We predict the positive class when `p` is at least 0.5, which is exactly when `z >= 0`.

### Training with log loss

Squared error behaves poorly for probabilities, so logistic regression minimizes *binary cross-entropy*, also called log loss. For a true label `y` in {0, 1}:

`loss = -(y log(p) + (1 - y) log(1 - p))`

Log loss punishes confident wrong predictions harshly, which pushes the model toward well-calibrated probabilities.

### Multi-class extension

For more than two classes, *softmax regression* produces one probability per class using the softmax function, and training uses categorical cross-entropy. The decision rule becomes: predict the class with the highest probability.
""",
                    ),
                    (
                        "Decision Boundaries",
                        11,
                        """## Where the model changes its mind

A decision boundary is the set of points where the predicted class is tied. For logistic regression the boundary is the line (or hyperplane) where `w·x + b = 0`.

### Linear vs non-linear boundaries

A linear boundary can only separate classes that are linearly separable. When classes are interleaved — for example, a ring of one class surrounding another — no straight line works. Options include:

- **Feature engineering**: add polynomial or interaction terms so the boundary can curve in the original space.
- **Non-linear models**: decision trees, kernel methods, or neural networks learn curved boundaries directly.

### Boundaries are not the whole story

Two models can share the same boundary and still differ in how confident they are far from it. Inspecting predicted probabilities, not just the boundary, reveals whether a model is well calibrated.
""",
                    ),
                    (
                        "Evaluating Classifiers",
                        13,
                        """## Beyond accuracy

Accuracy is the fraction of predictions that are correct. It is misleading when classes are imbalanced: a model that always predicts the majority class can score 95% accuracy while being useless.

### The confusion matrix

Every binary prediction falls into one of four cells:

- **True positive** — predicted positive and actually positive.
- **False positive** — predicted positive but actually negative.
- **True negative** — predicted negative and actually negative.
- **False negative** — predicted negative but actually positive.

### Precision, recall, and F1

- **Precision** = TP / (TP + FP). Of the items flagged positive, how many were right?
- **Recall** = TP / (TP + FN). Of the truly positive items, how many were found?
- **F1 score** = harmonic mean of precision and recall. It balances the two when one matters more than the other.

Precision matters when false positives are costly, such as flagging spam that may hide a real invoice. Recall matters when false negatives are costly, such as screening for a disease.
""",
                    ),
                ],
            },
            {
                "title": "Model Evaluation",
                "description": "Measure generalization honestly and control overfitting.",
                "lessons": [
                    (
                        "Train, Validation, and Test Splits",
                        12,
                        """## Three datasets, three jobs

- **Training set** — used to fit the model parameters.
- **Validation set** — used to compare models and tune hyperparameters.
- **Test set** — touched once, at the very end, to estimate performance on unseen data.

### Why a separate test set

If you repeatedly evaluate on the same data while making choices, you gradually overfit to that data. The test score becomes optimistic. Keeping a test set untouched until the final evaluation gives an honest estimate.

### Cross-validation

When data is scarce, k-fold cross-validation splits the training data into k folds, trains on k-1 of them, and validates on the held-out fold, rotating until every fold has served as validation. Averaging the k scores gives a more stable estimate than a single split. Five folds is a common default.
""",
                    ),
                    (
                        "Precision, Recall, and F1",
                        10,
                        """## Choosing a threshold

Many classifiers output a probability and default to a 0.5 threshold. Moving the threshold trades precision against recall: raising it makes the model more conservative, so precision rises and recall falls.

### Reading the trade-off

A *precision–recall curve* plots precision against recall for every possible threshold. The area under this curve summarizes performance across all thresholds and is especially informative for imbalanced datasets, where the ROC curve can look deceptively good.

### Reporting responsibly

Always report the metric that matches the cost of errors in the real application. A medical screening model and a spam filter should not be judged by the same number, even if they were trained on similar data.
""",
                    ),
                    (
                        "Overfitting and Regularization",
                        15,
                        """## When the model memorizes instead of learning

Overfitting happens when a model captures noise specific to the training set. Its training loss keeps falling while validation loss rises. Signs include very high training accuracy paired with much lower validation accuracy.

### Detecting it

Plot training and validation loss against model complexity or training epochs. The gap between the two curves is the overfitting gap. Early stopping — halting training when validation loss stops improving — is a simple and effective remedy.

### Regularization techniques

- **L2 regularization (ridge)** adds a penalty proportional to the sum of squared weights, shrinking them toward zero and smoothing the model.
- **L1 regularization (lasso)** adds a penalty on absolute weights, which drives some weights exactly to zero and performs feature selection.
- **Dropout** randomly disables units during training in neural networks, preventing co-adaptation.
- **More data** is often the most reliable fix of all.

The strength of regularization is itself a hyperparameter tuned on the validation set.
""",
                    ),
                ],
            },
        ],
        "quizzes": [
            {
                "title": "Linear Models Checkpoint",
                "description": "Quick check on regression, loss, and gradient descent.",
                "module_index": 0,
                "questions": [
                    {
                        "prompt": "What does linear regression minimize?",
                        "options": [
                            "Mean squared error",
                            "Binary cross-entropy",
                            "The number of parameters",
                            "The learning rate",
                        ],
                        "correct_index": 0,
                        "topic": "Linear Regression",
                    },
                    {
                        "prompt": "In gradient descent, what does the learning rate control?",
                        "options": [
                            "The number of features",
                            "The size of each parameter update",
                            "The size of the training set",
                            "The intercept term",
                        ],
                        "correct_index": 1,
                        "topic": "Gradient Descent",
                    },
                    {
                        "prompt": "Which variant updates parameters after every single training example?",
                        "options": ["Batch gradient descent", "Mini-batch gradient descent", "Stochastic gradient descent", "Normal equations"],
                        "correct_index": 2,
                        "topic": "Gradient Descent",
                    },
                    {
                        "prompt": "Why is the closed-form normal equation rarely used with many features?",
                        "options": [
                            "It cannot handle an intercept",
                            "It is expensive and numerically unstable when features are correlated",
                            "It only works for classification",
                            "It requires a validation set",
                        ],
                        "correct_index": 1,
                        "topic": "Linear Regression",
                    },
                ],
            },
            {
                "title": "Classification Checkpoint",
                "description": "Logistic regression, boundaries, and evaluation metrics.",
                "module_index": 1,
                "questions": [
                    {
                        "prompt": "What does the logistic (sigmoid) function output?",
                        "options": [
                            "Any real number",
                            "A probability between 0 and 1",
                            "A class label directly",
                            "The mean squared error",
                        ],
                        "correct_index": 1,
                        "topic": "Logistic Regression",
                    },
                    {
                        "prompt": "Which loss function is used to train logistic regression?",
                        "options": ["Mean squared error", "Hinge loss", "Binary cross-entropy", "L1 penalty"],
                        "correct_index": 2,
                        "topic": "Logistic Regression",
                    },
                    {
                        "prompt": "Recall is computed as…",
                        "options": [
                            "TP / (TP + FP)",
                            "TP / (TP + FN)",
                            "TN / (TN + FP)",
                            "TP / (TP + TN)",
                        ],
                        "correct_index": 1,
                        "topic": "Evaluating Classifiers",
                    },
                    {
                        "prompt": "A model always predicts the majority class on a dataset that is 95% negative. Its accuracy is 95%. What does this show?",
                        "options": [
                            "The model is excellent",
                            "Accuracy alone is misleading on imbalanced data",
                            "Recall must also be 95%",
                            "The decision boundary is non-linear",
                        ],
                        "correct_index": 1,
                        "topic": "Evaluating Classifiers",
                    },
                    {
                        "prompt": "What is the decision boundary of logistic regression?",
                        "options": [
                            "A circle around the origin",
                            "The hyperplane where w·x + b = 0",
                            "The point with maximum probability",
                            "The mean of the training data",
                        ],
                        "correct_index": 1,
                        "topic": "Decision Boundaries",
                    },
                ],
            },
            {
                "title": "Model Evaluation Checkpoint",
                "description": "Splits, cross-validation, and regularization.",
                "module_index": 2,
                "questions": [
                    {
                        "prompt": "Which dataset should be touched only once, for the final estimate?",
                        "options": ["Training set", "Validation set", "Test set", "Feature store"],
                        "correct_index": 2,
                        "topic": "Train/Validation/Test Splits",
                    },
                    {
                        "prompt": "In 5-fold cross-validation, how many times is the model trained?",
                        "options": ["1", "2", "5", "10"],
                        "correct_index": 2,
                        "topic": "Train/Validation/Test Splits",
                    },
                    {
                        "prompt": "What is a clear sign of overfitting?",
                        "options": [
                            "Training loss and validation loss both fall",
                            "Training loss falls while validation loss rises",
                            "Validation loss is lower than training loss",
                            "The learning rate is small",
                        ],
                        "correct_index": 1,
                        "topic": "Overfitting and Regularization",
                    },
                    {
                        "prompt": "Which regularization method drives some weights exactly to zero?",
                        "options": ["L2 regularization", "Dropout", "L1 regularization", "Early stopping"],
                        "correct_index": 2,
                        "topic": "Overfitting and Regularization",
                    },
                ],
            },
        ],
    },
    {
        "title": "Human Anatomy & Physiology",
        "subject": "Biology",
        "description": (
            "An introduction to the structure and function of the human body, starting from cells and tissues "
            "and moving into the cardiovascular system."
        ),
        "published": True,
        "modules": [
            {
                "title": "Cells and Tissues",
                "description": "The building blocks of every organ system.",
                "lessons": [
                    (
                        "Cell Structure",
                        12,
                        """## The basic unit of life

The human body contains trillions of cells, each enclosed by a **plasma membrane** that controls what enters and leaves. The membrane is a phospholipid bilayer with embedded proteins that act as channels, pumps, and receptors.

### Organelles and their roles

- **Nucleus** — stores DNA and coordinates gene expression.
- **Mitochondria** — produce ATP through oxidative phosphorylation.
- **Ribosomes** — assemble proteins from amino acids.
- **Endoplasmic reticulum** — rough ER folds and modifies proteins; smooth ER synthesizes lipids.
- **Golgi apparatus** — packages and sorts proteins for transport.
- **Lysosomes** — contain enzymes that digest cellular waste.

### Homeostasis

Cells maintain a stable internal environment — temperature, pH, ion concentrations — despite external changes. This regulation, called *homeostasis*, is a recurring theme across every system in the course.
""",
                    ),
                    (
                        "Epithelial and Connective Tissue",
                        11,
                        """## Four tissue types

The human body is built from four primary tissue types: epithelial, connective, muscle, and nervous.

### Epithelial tissue

Epithelium covers surfaces and lines cavities. Its cells are tightly packed with little extracellular matrix and rest on a basement membrane. It is classified by shape (squamous, cuboidal, columnar) and by the number of layers (simple or stratified). Simple squamous epithelium forms the thin walls of alveoli, where diffusion must be fast.

### Connective tissue

Connective tissue supports, binds, and protects other tissues. It has relatively few cells and abundant extracellular matrix, which may be protein fibres (collagen, elastin) embedded in ground substance. Bone, cartilage, blood, and adipose tissue are all connective tissues. Blood, for example, has plasma as its matrix and red and white blood cells suspended within it.
""",
                    ),
                ],
            },
            {
                "title": "The Cardiovascular System",
                "description": "The heart, the vessels, and the cycle that moves blood through both.",
                "lessons": [
                    (
                        "Heart Anatomy",
                        14,
                        """## A four-chambered pump

The heart has four chambers. The two **atria** receive blood and the two **ventricles** pump it out. The right side handles deoxygenated blood and sends it to the lungs; the left side handles oxygenated blood and sends it to the rest of the body.

### Valves keep flow one-way

- **Tricuspid valve** — between right atrium and right ventricle.
- **Pulmonary valve** — between right ventricle and pulmonary artery.
- **Mitral (bicuspid) valve** — between left atrium and left ventricle.
- **Aortic valve** — between left ventricle and aorta.

### Why the left ventricle is thicker

The left ventricle must generate enough pressure to push blood through the entire systemic circulation, so its muscular wall is roughly three times thicker than the right ventricle's. The right ventricle only pumps to the nearby lungs.
""",
                    ),
                    (
                        "Blood Vessels and Circulation",
                        12,
                        """## Arteries, capillaries, and veins

- **Arteries** carry blood away from the heart under high pressure. They have thick elastic walls and a smooth muscle layer that adjusts diameter.
- **Capillaries** are microscopic vessels with walls one cell thick. They are the site of exchange of gases, nutrients, and waste between blood and tissue.
- **Veins** return blood to the heart under low pressure. They have thinner walls and contain valves that prevent backflow.

### Two circuits

The **pulmonary circuit** carries blood from the right ventricle to the lungs and back to the left atrium. The **systemic circuit** carries blood from the left ventricle to the body and back to the right atrium. Every drop of blood passes through both circuits in sequence.

### Blood pressure

Blood pressure is the force exerted on vessel walls, written as systolic over diastolic pressure in millimetres of mercury. A typical resting value is 120/80 mmHg. Arterioles are the main site of resistance and therefore the main regulators of blood pressure.
""",
                    ),
                    (
                        "The Cardiac Cycle",
                        13,
                        """## One heartbeat, step by step

A single cardiac cycle lasts about 0.8 seconds at a resting heart rate of 75 beats per minute. It alternates between relaxation (*diastole*) and contraction (*systole*).

### The sequence

1. **Atrial systole** — the atria contract and top off the ventricles.
2. **Isovolumetric contraction** — ventricles begin to contract with all valves closed, so pressure rises sharply.
3. **Ventricular ejection** — pressure opens the pulmonary and aortic valves and blood is ejected.
4. **Isovolumetric relaxation** — ventricles relax with all valves closed; pressure falls.
5. **Ventricular filling** — the atrioventricular valves open and blood flows from the atria.

### Electrical control

The **sinoatrial (SA) node** in the right atrium is the natural pacemaker; it fires spontaneously and sets the heart rate. The signal travels through the atria to the **atrioventricular (AV) node**, which delays it briefly so the atria can finish emptying, then spreads through the ventricles via the bundle branches and Purkinje fibres.

### Heart sounds

The familiar "lub-dub" is produced by valve closure: the first sound by the atrioventricular valves, the second by the semilunar valves.
""",
                    ),
                ],
            },
        ],
        "quizzes": [
            {
                "title": "Cells & Tissues Quiz",
                "description": "Organelles, tissue types, and homeostasis.",
                "module_index": 0,
                "questions": [
                    {
                        "prompt": "Which organelle produces most of the cell's ATP?",
                        "options": ["Ribosome", "Mitochondrion", "Golgi apparatus", "Nucleus"],
                        "correct_index": 1,
                        "topic": "Cell Structure",
                    },
                    {
                        "prompt": "Blood is classified as which tissue type?",
                        "options": ["Epithelial", "Muscle", "Connective", "Nervous"],
                        "correct_index": 2,
                        "topic": "Tissues",
                    },
                    {
                        "prompt": "Simple squamous epithelium is well suited for…",
                        "options": [
                            "Fast diffusion across a thin barrier",
                            "Storing calcium",
                            "Producing hormones",
                            "Generating action potentials",
                        ],
                        "correct_index": 0,
                        "topic": "Tissues",
                    },
                ],
            },
            {
                "title": "Cardiovascular Quiz",
                "description": "Heart anatomy, vessels, and the cardiac cycle.",
                "module_index": 1,
                "questions": [
                    {
                        "prompt": "Which chamber pumps oxygenated blood to the whole body?",
                        "options": ["Right atrium", "Right ventricle", "Left atrium", "Left ventricle"],
                        "correct_index": 3,
                        "topic": "Heart Anatomy",
                    },
                    {
                        "prompt": "Exchange of gases and nutrients happens mainly in…",
                        "options": ["Arteries", "Capillaries", "Veins", "The aorta"],
                        "correct_index": 1,
                        "topic": "Blood Vessels",
                    },
                    {
                        "prompt": "What is the role of the AV node?",
                        "options": [
                            "It is the natural pacemaker",
                            "It delays the electrical signal so the atria can empty",
                            "It opens the aortic valve",
                            "It produces red blood cells",
                        ],
                        "correct_index": 1,
                        "topic": "Cardiac Cycle",
                    },
                    {
                        "prompt": "Which vessels are the main regulators of blood pressure?",
                        "options": ["Venules", "Arterioles", "Capillaries", "The vena cava"],
                        "correct_index": 1,
                        "topic": "Blood Vessels",
                    },
                ],
            },
        ],
    },
    {
        "title": "Data Structures in Python",
        "subject": "Computer Science",
        "description": (
            "Core data structures and the trade-offs behind them, with Python implementations and "
            "complexity analysis."
        ),
        "published": True,
        "modules": [
            {
                "title": "Linear Structures",
                "description": "Arrays, stacks, and queues.",
                "lessons": [
                    (
                        "Arrays and Dynamic Lists",
                        12,
                        """## Contiguous storage

An array stores elements in contiguous memory, which makes indexing `O(1)`. Appending to a fixed-size array is `O(1)` when there is spare capacity, but inserting or deleting in the middle costs `O(n)` because elements must shift.

### Python lists grow geometrically

Python's `list` is a dynamic array. When it runs out of capacity it allocates a larger block (roughly 1.125x the old size) and copies elements over. Because the capacity grows geometrically, the *amortized* cost of `append` is `O(1)` even though occasional resizes are `O(n)`.

### Complexity summary

- Index access: `O(1)`
- Append: amortized `O(1)`
- Insert or pop at position `i`: `O(n)`
- Membership test `x in lst`: `O(n)`
""",
                    ),
                    (
                        "Stacks",
                        10,
                        """## Last in, first out

A stack supports `push` (add to top), `pop` (remove from top), and `peek` (look at the top without removing). All three are `O(1)`.

### The classic uses

- **Undo history** — each action is pushed; undo pops.
- **Balanced brackets** — push open brackets, pop on close, and check they match.
- **Depth-first search** — the call stack or an explicit stack tracks where to go next.
- **Expression evaluation** — stacks evaluate postfix and infix expressions.

### Implementation note

In Python, a plain `list` is an efficient stack: `append` and `pop` from the end are both amortized `O(1)`. Avoid `pop(0)`, which is `O(n)`.
""",
                    ),
                    (
                        "Queues",
                        11,
                        """## First in, first out

A queue supports `enqueue` (add to the back) and `dequeue` (remove from the front). Both should be `O(1)`.

### Why a plain list is the wrong tool

`list.pop(0)` shifts every remaining element left, which is `O(n)`. Use `collections.deque`, a doubly linked block structure that supports `O(1)` appends and pops at both ends.

### Where queues appear

- **Breadth-first search** — the queue holds the frontier of unvisited nodes.
- **Task scheduling** — printers, servers, and thread pools process work in arrival order.
- **Buffering** — streams and message brokers buffer data in queues.

### Circular buffers

A fixed-capacity queue can be implemented as an array with head and tail indices that wrap around. This is a common pattern in real-time systems where allocation must be avoided.
""",
                    ),
                ],
            },
            {
                "title": "Trees and Graphs",
                "description": "Hierarchical and networked structures.",
                "lessons": [
                    (
                        "Binary Trees",
                        14,
                        """## A node with at most two children

A binary tree is a hierarchical structure where each node has a left and right child. Key vocabulary: the **root** is the top node, **leaves** have no children, and the **height** is the number of edges on the longest root-to-leaf path.

### Traversals

- **Pre-order** (root, left, right) — useful for copying a tree.
- **In-order** (left, root, right) — visits a binary search tree in sorted order.
- **Post-order** (left, right, root) — useful for deleting or evaluating an expression tree.
- **Level-order** (breadth-first) — uses a queue.

### Binary search trees

In a BST, every node's left subtree holds smaller keys and its right subtree larger keys. Search, insert, and delete are `O(h)` where `h` is the height. A balanced tree has `h = O(log n)`, but a degenerate tree inserted in sorted order has `h = O(n)`. Self-balancing trees such as AVL and red-black trees maintain `O(log n)` height.
""",
                    ),
                    (
                        "Graph Traversal",
                        15,
                        """## Visiting every vertex

A graph is a set of vertices connected by edges. Traversal algorithms visit every reachable vertex exactly once and are the basis of pathfinding, cycle detection, and connectivity analysis.

### Breadth-first search

BFS explores level by level using a queue. It finds the shortest path in an unweighted graph and runs in `O(V + E)` time.

### Depth-first search

DFS goes as deep as possible before backtracking, using recursion or an explicit stack. It is used for topological sorting, detecting cycles, and finding connected components.

### Weighted graphs

When edges have weights, Dijkstra's algorithm finds shortest paths from a source in `O((V + E) log V)` with a binary heap. It relies on non-negative edge weights; negative weights require Bellman-Ford.
""",
                    ),
                    (
                        "Hashing",
                        13,
                        """## Constant-time lookup by key

A hash table maps keys to values using a hash function that turns a key into an array index. With a good hash function and controlled load factor, insert, search, and delete are `O(1)` on average.

### Collisions

Two keys can hash to the same index. Two common resolutions:

- **Chaining** — each bucket holds a list of entries.
- **Open addressing** — probe other slots (linear, quadratic, or double hashing).

### Python dictionaries

Python's `dict` is a hash table with open addressing. Since Python 3.7 it preserves insertion order. Keys must be hashable (immutable and consistently hashable), which is why lists cannot be keys but tuples can.

### Load factor

The load factor is the number of entries divided by the number of buckets. When it exceeds a threshold (often 0.66), the table resizes and rehashes all entries. This keeps average lookup cost near constant.
""",
                    ),
                ],
            },
        ],
        "quizzes": [
            {
                "title": "Linear Structures Quiz",
                "description": "Lists, stacks, and queues.",
                "module_index": 0,
                "questions": [
                    {
                        "prompt": "What is the amortized cost of appending to a Python list?",
                        "options": ["O(n)", "O(log n)", "O(1)", "O(n^2)"],
                        "correct_index": 2,
                        "topic": "Arrays and Dynamic Lists",
                    },
                    {
                        "prompt": "Which Python structure should you use for a queue?",
                        "options": ["list", "collections.deque", "set", "dict"],
                        "correct_index": 1,
                        "topic": "Queues",
                    },
                    {
                        "prompt": "A stack is used in which of these tasks?",
                        "options": [
                            "Checking balanced brackets",
                            "Breadth-first search",
                            "Print job scheduling",
                            "Sorting a dictionary",
                        ],
                        "correct_index": 0,
                        "topic": "Stacks",
                    },
                ],
            },
            {
                "title": "Trees & Graphs Quiz",
                "description": "Traversals, search trees, and hashing.",
                "module_index": 1,
                "questions": [
                    {
                        "prompt": "Which traversal visits a binary search tree in sorted order?",
                        "options": ["Pre-order", "In-order", "Post-order", "Level-order"],
                        "correct_index": 1,
                        "topic": "Binary Trees",
                    },
                    {
                        "prompt": "Which algorithm finds shortest paths in an unweighted graph?",
                        "options": ["Depth-first search", "Breadth-first search", "Dijkstra's algorithm", "Bellman-Ford"],
                        "correct_index": 1,
                        "topic": "Graph Traversal",
                    },
                    {
                        "prompt": "Dijkstra's algorithm requires which property of edge weights?",
                        "options": ["All weights equal", "Non-negative weights", "Integer weights only", "Negative weights allowed"],
                        "correct_index": 1,
                        "topic": "Graph Traversal",
                    },
                    {
                        "prompt": "Why can a list not be used as a dictionary key?",
                        "options": [
                            "It is too large",
                            "It is not hashable because it is mutable",
                            "Dictionaries only accept strings",
                            "It is slower than a tuple",
                        ],
                        "correct_index": 1,
                        "topic": "Hashing",
                    },
                ],
            },
        ],
    },
]

# (course_index, module_index, lesson_index) completed by the primary student.
STUDENT_COMPLETED = [(0, 0, 0), (0, 0, 1), (0, 0, 2), (0, 1, 0), (1, 0, 0)]
# Quiz attempts: (course_index, quiz_index, correct_count)
STUDENT_ATTEMPTS = [(0, 0, 3), (0, 1, 3), (1, 0, 1)]
# Days ago -> minutes studied
STUDY_HISTORY = {10: 25, 9: 40, 8: 30, 7: 0, 6: 45, 5: 35, 4: 20, 3: 50, 2: 30, 1: 42, 0: 18}


def _get_or_create_user(db, email: str, password: str, full_name: str, role: str) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user:
        return user
    user = User(
        email=email,
        full_name=full_name,
        hashed_password=hash_password(password),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.flush()
    print(f"  + account {email} ({role})")
    return user


def _seed_courses(db, teacher: User) -> list[dict]:
    created: list[dict] = []
    for spec in COURSES:
        course = db.scalar(select(Course).where(Course.title == spec["title"]))
        if course is None:
            course = Course(
                title=spec["title"],
                description=spec["description"],
                subject=spec["subject"],
                teacher_id=teacher.id,
                published=spec["published"],
            )
            db.add(course)
            db.flush()
            print(f"  + course '{course.title}'")
            module_refs: list[Module] = []
            for module_pos, module_spec in enumerate(spec["modules"]):
                module = Module(
                    course_id=course.id,
                    title=module_spec["title"],
                    description=module_spec["description"],
                    position=module_pos,
                )
                db.add(module)
                db.flush()
                module_refs.append(module)
                for lesson_pos, (title, minutes, content) in enumerate(module_spec["lessons"]):
                    db.add(
                        Lesson(
                            module_id=module.id,
                            title=title,
                            content_md=content.strip() + "\n",
                            position=lesson_pos,
                            estimated_minutes=minutes,
                        )
                    )
            db.flush()

            quiz_refs: list[Quiz] = []
            for quiz_spec in spec["quizzes"]:
                module = module_refs[quiz_spec["module_index"]]
                quiz = Quiz(
                    title=quiz_spec["title"],
                    description=quiz_spec["description"],
                    course_id=course.id,
                    module_id=module.id,
                    created_by=teacher.id,
                    published=True,
                )
                db.add(quiz)
                db.flush()
                quiz_refs.append(quiz)
                for q_pos, question in enumerate(quiz_spec["questions"]):
                    db.add(
                        QuizQuestion(
                            quiz_id=quiz.id,
                            prompt=question["prompt"],
                            options_json=json.dumps(question["options"]),
                            correct_index=question["correct_index"],
                            topic=question["topic"],
                            position=q_pos,
                        )
                    )
            db.commit()
            created.append({"course": course, "modules": module_refs, "quizzes": quiz_refs})
        else:
            modules = list(db.scalars(select(Module).where(Module.course_id == course.id).order_by(Module.position)).all())
            quizzes = list(db.scalars(select(Quiz).where(Quiz.course_id == course.id).order_by(Quiz.id)).all())
            created.append({"course": course, "modules": modules, "quizzes": quizzes})
    return created


def _seed_activity(db, student: User, other_students: list[User], seeded: list[dict]) -> None:
    if not seeded:
        return
    first = seeded[0]
    second = seeded[1] if len(seeded) > 1 else None

    # Enroll the primary student in the first two courses and the others in the first.
    for student_row in [student, *other_students]:
        for entry in [first, *([second] if second and student_row is student else [])]:
            course = entry["course"]
            exists = db.scalar(
                select(Enrollment).where(Enrollment.user_id == student_row.id, Enrollment.course_id == course.id)
            )
            if not exists:
                db.add(Enrollment(user_id=student_row.id, course_id=course.id))
    db.commit()

    if db.scalar(select(StudyLog.id).where(StudyLog.user_id == student.id).limit(1)) is not None:
        return  # activity already seeded

    today = utcnow().date()

    # Lesson completions
    for course_index, module_index, lesson_index in STUDENT_COMPLETED:
        entry = seeded[course_index]
        module = entry["modules"][module_index]
        lessons = list(db.scalars(select(Lesson).where(Lesson.module_id == module.id).order_by(Lesson.position)).all())
        if lesson_index >= len(lessons):
            continue
        lesson = lessons[lesson_index]
        exists = db.scalar(
            select(LessonProgress).where(
                LessonProgress.user_id == student.id, LessonProgress.lesson_id == lesson.id
            )
        )
        if not exists:
            db.add(
                LessonProgress(
                    user_id=student.id,
                    lesson_id=lesson.id,
                    completed=True,
                    completed_at=utcnow() - timedelta(days=10 - len(STUDENT_COMPLETED) + 1),
                )
            )
    db.commit()

    # Study-time history
    for days_ago, minutes in STUDY_HISTORY.items():
        if minutes <= 0:
            continue
        db.add(
            StudyLog(
                user_id=student.id,
                course_id=first["course"].id,
                lesson_id=None,
                document_id=None,
                seconds=minutes * 60,
                activity_date=today - timedelta(days=days_ago),
            )
        )
    db.commit()

    # Quiz attempts with a realistic wrong-answer pattern (weak topics)
    for course_index, quiz_index, correct_count in STUDENT_ATTEMPTS:
        entry = seeded[course_index]
        if quiz_index >= len(entry["quizzes"]):
            continue
        quiz = entry["quizzes"][quiz_index]
        questions = list(
            db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id == quiz.id).order_by(QuizQuestion.position)).all()
        )
        if not questions:
            continue
        already = db.scalar(
            select(QuizAttempt.id).where(QuizAttempt.user_id == student.id, QuizAttempt.quiz_id == quiz.id).limit(1)
        )
        if already is not None:
            continue
        review = []
        for q_index, question in enumerate(questions):
            is_correct = q_index < correct_count
            selected = question.correct_index if is_correct else (question.correct_index + 1) % 4
            try:
                options = json.loads(question.options_json)
            except json.JSONDecodeError:
                options = []
            review.append(
                {
                    "question_id": question.id,
                    "prompt": question.prompt,
                    "options": options,
                    "selected_index": selected,
                    "correct_index": question.correct_index,
                    "correct": is_correct,
                    "topic": question.topic,
                }
            )
        total = len(questions)
        db.add(
            QuizAttempt(
                quiz_id=quiz.id,
                user_id=student.id,
                score_percent=round((correct_count / total) * 100, 1),
                correct_count=correct_count,
                total=total,
                answers_json=json.dumps(review),
                created_at=utcnow() - timedelta(days=max(0, 3 - quiz_index)),
            )
        )
    db.commit()


def seed(reset: bool = False) -> None:
    ensure_storage()
    if reset:
        print("Resetting all tables…")
        Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        print("Seeding accounts…")
        users = {email: _get_or_create_user(db, email, password, name, role) for email, password, name, role in ACCOUNTS}
        db.commit()

        teacher = users["teacher@learnsphere.ai"]
        admin = users["admin@learnsphere.ai"]
        student = users["student@learnsphere.ai"]
        other_students = [users["ananya@learnsphere.ai"], users["kabir@learnsphere.ai"]]

        print("Seeding courses…")
        seeded = _seed_courses(db, teacher)
        print("Seeding student activity…")
        _seed_activity(db, student, other_students, seeded)

        print()
        print("Seed complete. Sign in with:")
        print("  Admin    admin@learnsphere.ai    / Admin123!")
        print("  Teacher  teacher@learnsphere.ai  / Teacher123!")
        print("  Student  student@learnsphere.ai  / Student123!")
        print(f"  (admin account id={admin.id}, courses={len(seeded)})")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed LearnSphere AI with demo accounts and curriculum.")
    parser.add_argument("--reset", action="store_true", help="Drop all tables before seeding.")
    args = parser.parse_args(argv)
    seed(reset=args.reset)
    return 0


if __name__ == "__main__":
    sys.exit(main())
