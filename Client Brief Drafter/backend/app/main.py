from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import init_db
from app.rbac import get_current_role, get_role_permissions
from app.routers import briefs, documents
from app.schemas import Role, RolePermissionsOut
from app.services.docx_assembler import create_corporate_template
from app.services.rag import get_vector_store


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    init_db()
    template_path = Path(settings.template_path)
    if not template_path.exists():
        create_corporate_template(template_path)
    yield


settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Autonomous Multi-Agent Client Briefing Platform with RAG, Guardrails, RBAC, and OpenXML Assembly.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(documents.router)
app.include_router(briefs.router)


@app.get("/api/health", tags=["System"])
def health_check():
    return {
        "status": "healthy",
        "app": settings.app_name,
        "version": settings.app_version,
        "llm_provider": settings.llm_provider,
        "indexed_chunks": get_vector_store().count(),
    }


@app.get("/api/auth/permissions", response_model=RolePermissionsOut, tags=["RBAC"])
def current_permissions(role: Role = Depends(get_current_role)):
    return get_role_permissions(role)
