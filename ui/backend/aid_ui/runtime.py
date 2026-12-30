from __future__ import annotations

import json
import os
from typing import Any

from aid_ui.catalog import joined_instructions, list_engineers
from aid_ui.paths import local_repo_root


def engineer_instructions(engineer: dict[str, Any]) -> str:
    return joined_instructions(engineer)


def model_spec() -> str:
    return (os.environ.get("AID_MODEL") or "").strip()


def cursor_sdk_url() -> str:
    return (os.environ.get("AID_CURSOR_SDK_URL") or os.environ.get("CURSOR_SDK_URL") or "").strip()


def cursor_api_key() -> str:
    return (os.environ.get("CURSOR_API_KEY") or "").strip()


def agno_available() -> bool:
    try:
        from agno.agent import Agent  # noqa: F401
        from agno.os import AgentOS  # noqa: F401
        return True
    except Exception:
        return False


def chat_adapter() -> str:
    if cursor_sdk_url() or cursor_api_key():
        return "cursor-sdk"
    return "stub"


def status_payload(github_live: bool) -> dict[str, Any]:
    return {
        "github": "live" if github_live else "stub",
        "agno": "live" if agno_available() else "stub",
        "a2a": "live",
        "chat": chat_adapter(),
        "model": None,
        "cursorSdk": bool(cursor_sdk_url() or cursor_api_key()),
        "cursorSignedIn": bool(cursor_api_key()),
        "controlPlanePro": False,
        "jointjsPlus": False,
    }


def build_prompt(
    message: str,
    mode: str,
    refs: list[dict[str, Any]],
    engineer: dict[str, Any],
    org: dict[str, Any] | None = None,
) -> str:
    lines = [joined_instructions(engineer), ""]
    if mode == "plan":
        lines.append("Mode: plan. Produce a numbered plan. Do not claim work is done.")
    else:
        lines.append("Mode: chat.")
    if refs:
        lines.append("Visible GitHub issues:")
        for ref in refs:
            lines.append("- #%s %s (%s)" % (
                ref.get("number"),
                ref.get("title") or "",
                ref.get("kind") or "issue",
            ))
    if org:
        lines.append("The user is editing the saved hierarchy or AI team.")
        lines.append(
            "If you change the org, include the full org JSON with nodes and edges. "
            "Keep existing x and y on nodes you do not move."
        )
        lines.append("Current org:")
        lines.append(json.dumps({"nodes": org.get("nodes") or [], "edges": org.get("edges") or []}))
    lines.append("")
    lines.append(message)
    return "\n".join(lines).strip()


def stub_reply(message: str, mode: str, refs: list[dict[str, Any]], engineer: dict[str, Any]) -> str:
    who = engineer.get("name") or engineer.get("id") or "A.I.D"
    cited = ", ".join("#%s" % r.get("number") for r in refs if r.get("number")) or "no issue refs"
    need_key = "Chat needs a Cursor API key from the same account."
    if mode == "plan":
        steps = [
            "Read %s and the visible GitHub issues (%s)." % (who, cited),
            "Name the issues in scope.",
            "List the smallest honest next edit on GitHub Issues/Projects.",
            "Stop. %s" % need_key,
        ]
        return "Plan (%s)\n%s" % (who, "\n".join("%d. %s" % (i + 1, s) for i, s in enumerate(steps)))
    return (
        "%s received: %s\n\nCited: %s.\n"
        "%s"
        % (who, message.strip() or "(empty)", cited, need_key)
    )


def resolve_chat_model(model: str | None, engineer: dict[str, Any]) -> str | None:
    chosen = (model or str(engineer.get("model") or "")).strip()
    if not chosen or chosen in ("default", "inherit-parent"):
        return None
    return chosen


def run_cursor_sdk(prompt: str, model: str | None) -> str | None:
    url = cursor_sdk_url()
    if not url:
        return None
    import httpx
    endpoint = url.rstrip("/")
    if not endpoint.endswith("/chat"):
        endpoint = endpoint + "/v1/chat"
    try:
        with httpx.Client(timeout=60.0) as client:
            res = client.post(endpoint, json={"message": prompt, "model": model or ""})
            res.raise_for_status()
            data = res.json()
            return str(data.get("content") or data.get("text") or data)
    except Exception as exc:
        return "Cursor SDK request failed: %s" % exc


def run_cursor_agent(prompt: str, model: str | None) -> str:
    if not cursor_api_key():
        return "Chat needs a Cursor API key from the same account."
    try:
        from cursor_sdk import Agent, AgentOptions, LocalAgentOptions
        result = Agent.prompt(
            prompt,
            AgentOptions(
                model=model,
                api_key=cursor_api_key(),
                tools=[],
                local=LocalAgentOptions(cwd=str(local_repo_root())),
            ),
        )
        text = str(getattr(result, "result", "") or "").strip()
        if text:
            return text
        status = getattr(result, "status", None) or "unknown"
        error = getattr(result, "error_message", None)
        if error:
            return "Cursor chat failed: %s" % error
        return "Cursor chat finished with no text (%s)." % status
    except Exception as exc:
        return "Cursor chat failed: %s" % exc


def cursor_models_payload() -> dict[str, Any]:
    if not cursor_api_key():
        return {"signedIn": False, "models": []}
    try:
        from cursor_sdk import Cursor
        rows = []
        for item in Cursor.models.list(api_key=cursor_api_key()):
            model_id = str(getattr(item, "id", "") or "").strip()
            if not model_id:
                continue
            name = str(getattr(item, "display_name", "") or model_id).strip() or model_id
            rows.append({"id": model_id, "name": name})
        return {"signedIn": True, "models": rows}
    except Exception as exc:
        return {"signedIn": True, "models": [], "error": str(exc)}


def complete_chat(
    message: str,
    mode: str,
    refs: list[dict[str, Any]],
    engineer: dict[str, Any],
    model: str | None = None,
    org: dict[str, Any] | None = None,
) -> dict[str, Any]:
    prompt = build_prompt(message, mode, refs, engineer, org)
    adapter = chat_adapter()
    chosen = resolve_chat_model(model, engineer)
    text = None
    if adapter == "cursor-sdk":
        if cursor_sdk_url():
            text = run_cursor_sdk(prompt, chosen)
        else:
            text = run_cursor_agent(prompt, chosen)
        if not text:
            text = "Cursor chat returned an empty reply."
    if not text:
        adapter = "stub"
        text = stub_reply(message, mode, refs, engineer)
    return {"content": text, "adapter": adapter, "engineerId": engineer.get("id")}


def _stub_model() -> Any:
    from dataclasses import dataclass
    from typing import Any as TypingAny, AsyncIterator, Iterator

    from agno.models.base import Model
    from agno.models.response import ModelResponse

    @dataclass
    class AidStubModel(Model):
        id: str = "aid-stub"
        name: str = "AID stub"
        provider: str = "aid"

        def invoke(self, *args: TypingAny, **kwargs: TypingAny) -> ModelResponse:
            messages = kwargs.get("messages") or (args[0] if args else [])
            last = ""
            if messages:
                last = str(getattr(messages[-1], "content", "") or "")
            return ModelResponse(
                content=(
                    "Local AgentOS stub model. Set AID_MODEL for a live provider. "
                    "Last user text: %s" % (last[:400],)
                )
            )

        async def ainvoke(self, *args: TypingAny, **kwargs: TypingAny) -> ModelResponse:
            return self.invoke(*args, **kwargs)

        def invoke_stream(self, *args: TypingAny, **kwargs: TypingAny) -> Iterator[ModelResponse]:
            yield self.invoke(*args, **kwargs)

        async def ainvoke_stream(self, *args: TypingAny, **kwargs: TypingAny) -> AsyncIterator[ModelResponse]:
            yield self.invoke(*args, **kwargs)

        def _parse_provider_response(self, response: TypingAny, **kwargs: TypingAny) -> ModelResponse:
            if isinstance(response, ModelResponse):
                return response
            return ModelResponse(content=str(response))

        def _parse_provider_response_delta(self, response: TypingAny) -> ModelResponse:
            return self._parse_provider_response(response)

    return AidStubModel()


def try_agentos(base_app: Any) -> Any:
    if not agno_available():
        return base_app
    spec = model_spec()
    try:
        from agno.agent import Agent
        from agno.os import AgentOS
        model = spec if spec else _stub_model()
        agents = []
        for row in list_engineers():
            agents.append(Agent(
                id=row["id"],
                name=row.get("name") or row["id"],
                description=row.get("description") or "",
                instructions=joined_instructions(row),
                model=model,
            ))
        team = None
        try:
            from agno.team import Team
            team = Team(
                id="aid-team",
                name="A.I.D",
                members=agents,
                model=model,
                instructions="Coordinate A.I.D engineer agents. GitHub Issues and Projects are source of truth.",
            )
        except Exception:
            team = None
        os_kwargs = {
            "agents": agents,
            "a2a_interface": True,
            "base_app": base_app,
            "on_route_conflict": "preserve_base_app",
        }
        if team is not None:
            os_kwargs["teams"] = [team]
        agent_os = AgentOS(**os_kwargs)
        return agent_os.get_app()
    except Exception:
        return base_app
