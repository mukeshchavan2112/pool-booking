from fastapi import APIRouter

from app.api.routes import admin, auth, bookings, health, tables, users, venues

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(venues.router)
api_router.include_router(tables.router)
api_router.include_router(bookings.router)
api_router.include_router(admin.router)
