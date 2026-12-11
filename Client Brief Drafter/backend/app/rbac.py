from fastapi import Depends, Header, HTTPException, status

from app.schemas import Role, RolePermissionsOut, SensitivityLevel, StructuredBrief

REDACTED_TEXT = "[REDACTED — Executive Clearance Required]"


def get_current_role(
    x_user_role: str = Header(default=Role.CONSULTANT.value, alias="X-User-Role")
) -> Role:
    """Resolve and validate the caller's RBAC role from the X-User-Role header."""
    try:
        return Role(x_user_role)
    except ValueError as exc:
        valid = ", ".join(r.value for r in Role)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid X-User-Role '{x_user_role}'. Must be one of: {valid}",
        ) from exc


def get_role_permissions(role: Role) -> RolePermissionsOut:
    """Return capability flags for a given role."""
    return RolePermissionsOut(
        role=role,
        can_upload_docs=role in (Role.CONSULTANT, Role.EXECUTIVE),
        can_generate_briefs=role in (Role.CONSULTANT, Role.EXECUTIVE),
        can_view_drafts=role in (Role.CONSULTANT, Role.EXECUTIVE),
        can_approve_briefs=role == Role.EXECUTIVE,
        can_access_confidential_risks=role == Role.EXECUTIVE,
    )


def require_upload_permission(role: Role = Depends(get_current_role)) -> Role:
    if role == Role.VIEWER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewer role is read-only and cannot upload or modify documents.",
        )
    return role


def require_generate_permission(role: Role = Depends(get_current_role)) -> Role:
    if role == Role.VIEWER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewer role cannot generate draft briefs.",
        )
    return role


def require_approve_permission(role: Role = Depends(get_current_role)) -> Role:
    if role != Role.EXECUTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the Executive role can approve briefs.",
        )
    return role


def apply_brief_rbac(brief: StructuredBrief, role: Role) -> StructuredBrief:
    """Redact confidential risk sections for non-Executive roles."""
    if role == Role.EXECUTIVE:
        return brief

    redacted_risks = []
    for risk in brief.key_risks:
        if risk.sensitivity == SensitivityLevel.CONFIDENTIAL:
            redacted_risks.append(
                risk.model_copy(
                    update={
                        "title": f"{risk.title} (Confidential)",
                        "description": REDACTED_TEXT,
                        "mitigation": REDACTED_TEXT,
                        "redacted": True,
                    }
                )
            )
        else:
            redacted_risks.append(risk)

    return brief.model_copy(update={"key_risks": redacted_risks})
