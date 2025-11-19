from __future__ import annotations

from typing import Any, Dict, List, Tuple

DomainCatalog = Dict[str, Dict[str, Any]]


def _slugify(value: str) -> str:
    return (
        value.lower().strip()
        .replace(" ", "_")
        .replace("-", "_")
        .replace("/", "_")
    )


DOMAIN_CATALOG: DomainCatalog = {
    "web_development": {
        "label": "Web Development",
        "default_language": "Python",
        "time_bands": {"short": 45, "standard": 90, "deep": 150},
        "languages": {
            "Python": {
                "concepts": [
                    "HTML Basics",
                    "CSS Fundamentals",
                    "Python Web Basics",
                    "Flask Routing",
                    "Templates & Jinja",
                    "REST APIs",
                    "Authentication",
                    "Testing APIs",
                    "Deployment Basics",
                ],
                "difficulty_overrides": {
                    "Deployment Basics": "Advanced",
                },
            },
            "Java": {
                "concepts": [
                    "Java Web Basics",
                    "Servlets & JSP",
                    "Spring Core",
                    "Spring Boot REST",
                    "Security & Auth",
                    "Testing Spring Apps",
                    "Deployment Pipelines"
                ],
                "difficulty_overrides": {
                    "Spring Boot REST": "Intermediate",
                    "Security & Auth": "Advanced",
                },
            },
            "C": {
                "concepts": [
                    "CGI Fundamentals",
                    "FastCGI Routing",
                    "Templating in C",
                    "Handling Forms",
                    "Security Considerations"
                ],
                "difficulty_overrides": {
                    "Security Considerations": "Advanced",
                },
            },
            "C++": {
                "concepts": [
                    "HTTP Servers in C++",
                    "Routing Basics",
                    "Template Engines",
                    "REST Handlers",
                    "Performance Profiling"
                ],
                "difficulty_overrides": {
                    "Performance Profiling": "Advanced",
                },
            },
        },
    },
    "data_science": {
        "label": "Data Science",
        "default_language": "Python",
        "time_bands": {"short": 60, "standard": 120, "deep": 180},
        "languages": {
            "Python": {
                "concepts": [
                    "Python Basics",
                    "Numpy Essentials",
                    "Pandas DataFrames",
                    "Data Cleaning",
                    "Data Visualization",
                    "Statistics Basics",
                    "Scikit-Learn Workflow",
                    "Model Evaluation",
                ],
                "difficulty_overrides": {
                    "Model Evaluation": "Advanced",
                    "Statistics Basics": "Intermediate",
                },
            },
            "Java": {
                "concepts": [
                    "Java Syntax Refresher",
                    "Collections for Data",
                    "Apache Spark Basics",
                    "Spark DataFrames",
                    "Spark ML Pipelines",
                ],
                "difficulty_overrides": {
                    "Spark ML Pipelines": "Advanced",
                },
            },
            "C": {
                "concepts": [
                    "C Data Parsing",
                    "Matrix Operations in C",
                    "CSV Stream Processing",
                    "Numerical Recipes",
                    "Statistics in C",
                    "Optimizing C Pipelines",
                ],
                "difficulty_overrides": {
                    "Optimizing C Pipelines": "Advanced",
                    "Statistics in C": "Intermediate",
                },
            },
            "C++": {
                "concepts": [
                    "C++ STL Refresher",
                    "Eigen Basics",
                    "Data Wrangling in C++",
                    "Parallel Algorithms",
                    "ML Inference Pipelines",
                ],
                "difficulty_overrides": {
                    "Parallel Algorithms": "Advanced",
                    "ML Inference Pipelines": "Advanced",
                },
            },
        },
    },
    "network_engineering": {
        "label": "Network Engineering",
        "default_language": "Python",
        "time_bands": {"short": 40, "standard": 80, "deep": 140},
        "languages": {
            "Python": {
                "concepts": [
                    "OSI Model",
                    "TCP/IP Fundamentals",
                    "Subnetting",
                    "Routing Protocols",
                    "Network Automation Basics",
                    "Netmiko Automation",
                    "Monitoring & Telemetry",
                ],
                "difficulty_overrides": {
                    "Routing Protocols": "Advanced",
                },
            },
            "C": {
                "concepts": [
                    "Sockets Programming",
                    "Packet Parsing",
                    "Multithreaded Servers",
                    "Network Security Basics",
                ],
                "difficulty_overrides": {
                    "Multithreaded Servers": "Advanced",
                },
            },
            "Java": {
                "concepts": [
                    "Java Networking APIs",
                    "NIO Channels",
                    "Asynchronous Servers",
                    "gRPC Services",
                    "Network Observability",
                ],
                "difficulty_overrides": {
                    "Asynchronous Servers": "Advanced",
                },
            },
            "C++": {
                "concepts": [
                    "Boost ASIO Basics",
                    "Packet Inspection",
                    "High-performance Routers",
                    "Low-latency Telemetry",
                ],
                "difficulty_overrides": {
                    "High-performance Routers": "Advanced",
                },
            },
        },
    },
    "ai_ml": {
        "label": "AI / Machine Learning",
        "default_language": "Python",
        "time_bands": {"short": 60, "standard": 120, "deep": 200},
        "languages": {
            "Python": {
                "concepts": [
                    "Linear Algebra Refresher",
                    "Calculus for ML",
                    "Gradient Descent",
                    "Neural Networks",
                    "CNN Basics",
                    "RNN & Transformers",
                    "Prompt Engineering",
                    "Deploying ML Models",
                ],
                "difficulty_overrides": {
                    "Deploying ML Models": "Advanced",
                },
            },
            "C++": {
                "concepts": [
                    "C++ Numerics",
                    "Eigen Basics",
                    "Custom Layers",
                    "ONNX Runtime",
                ],
                "difficulty_overrides": {
                    "Custom Layers": "Advanced",
                },
            },
            "Java": {
                "concepts": [
                    "Java ML Ecosystem",
                    "DeepLearning4J Pipelines",
                    "Model Serving with Spring",
                    "JVM Performance Tuning",
                ],
                "difficulty_overrides": {
                    "Model Serving with Spring": "Advanced",
                },
            },
            "C": {
                "concepts": [
                    "C Numerical Methods",
                    "Matrix Libraries in C",
                    "Embedded ML Basics",
                    "Optimizing Inference Kernels",
                ],
                "difficulty_overrides": {
                    "Optimizing Inference Kernels": "Advanced",
                },
            },
        },
    },
    "cs_fundamentals": {
        "label": "CS Fundamentals",
        "default_language": "Python",
        "time_bands": {"short": 30, "standard": 75, "deep": 120},
        "languages": {
            "Python": {
                "concepts": [
                    "Algorithms Big-O",
                    "Arrays & Strings",
                    "Linked Lists",
                    "Stacks & Queues",
                    "Trees & Graphs",
                    "Dynamic Programming",
                    "System Design Basics",
                ],
            },
            "Java": {
                "concepts": [
                    "Java Collections",
                    "Generics",
                    "Concurrency Basics",
                    "JVM Memory Model",
                ],
                "difficulty_overrides": {
                    "Concurrency Basics": "Advanced",
                },
            },
            "C": {
                "concepts": [
                    "Pointers & Memory",
                    "Bit Manipulation",
                    "Data Structures in C",
                ],
            },
            "C++": {
                "concepts": [
                    "STL Overview",
                    "Templates",
                    "Memory Management",
                    "Modern C++ Features",
                ],
                "difficulty_overrides": {
                    "Templates": "Advanced",
                },
            },
        },
    },
}


def normalize_domain_key(domain: str | None) -> str:
    if not domain:
        return "web_development"
    slug = _slugify(domain)
    if slug in DOMAIN_CATALOG:
        return slug
    return "web_development"


def get_domain_track(
    domain: str | None,
    programming_language: str | None = None,
) -> Tuple[str, str, Dict[str, Any]]:
    domain_key = normalize_domain_key(domain)
    domain_config = DOMAIN_CATALOG[domain_key]

    if programming_language:
        lang_candidate = programming_language.strip()
    else:
        lang_candidate = domain_config["default_language"]

    languages = domain_config["languages"]
    if lang_candidate not in languages:
        lang_candidate = domain_config["default_language"]

    lang_config = languages[lang_candidate]
    return domain_key, lang_candidate, {
        **lang_config,
        "time_bands": domain_config["time_bands"],
        "domain_label": domain_config["label"],
    }


def list_domains() -> List[Dict[str, Any]]:
    catalog = []
    for slug, config in DOMAIN_CATALOG.items():
        catalog.append(
            {
                "id": slug,
                "label": config["label"],
                "default_language": config["default_language"],
                "languages": list(config["languages"].keys()),
            }
        )
    return catalog


