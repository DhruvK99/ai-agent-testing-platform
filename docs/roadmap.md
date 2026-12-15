# AgentEval roadmap

This file lists possible future work. Nothing here is built yet.

## Version 2 roadmap

| Priority | Feature | Why |
| --- | --- | --- |
| 1 | AI test-case generator | Automates test creation |
| 2 | Regression testing | Makes version comparisons possible |
| 3 | Tool-call and trajectory evaluation | Tests actual agent behaviour |
| 4 | AI failure analysis | Makes results more useful |
| 5 | Agent red-teaming | Adds adversarial testing |
| 6 | Token and cost tracking | Adds operational metrics |
| 7 | Parallel execution | Improves scalability |
| 8 | Framework integrations | Expands compatibility |

## Platform and safety work

These items are needed before the app can run as a shared or public service.

- User accounts and access control
- Secure credential storage for agent keys
- CORS setup and outbound allowlisting
- A managed database and a durable job queue for test runs
- More evaluation methods, such as semantic similarity or custom rules

## Top five for the README

1. AI test-case generation
2. Regression testing between runs
3. Tool-call and trajectory evaluation
4. User accounts and access control
5. A hosted demo with a managed database and a durable job queue
