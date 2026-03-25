"""Skill templates for the hybrid decomposition system.

Each template defines a known domain pattern with pre-built tasks,
tool hints, and output sections. The template matcher uses keyword
matching to select the right template — no LLM call needed.
"""
from agents.templates.startup_template import STARTUP_ANALYZER_TEMPLATE
from agents.templates.launch_template import LAUNCH_PLANNER_TEMPLATE
from agents.templates.proposal_template import PROPOSAL_EVALUATOR_TEMPLATE

ALL_TEMPLATES = [
    STARTUP_ANALYZER_TEMPLATE,
    LAUNCH_PLANNER_TEMPLATE,
    PROPOSAL_EVALUATOR_TEMPLATE,
]

__all__ = [
    "ALL_TEMPLATES",
    "STARTUP_ANALYZER_TEMPLATE",
    "LAUNCH_PLANNER_TEMPLATE",
    "PROPOSAL_EVALUATOR_TEMPLATE",
]
