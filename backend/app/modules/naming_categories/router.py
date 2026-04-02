from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.models import User

from .models import NamingCategory
from .schemas import NamingCategoryCreate, NamingCategoryOut, NamingCategoryUpdate

router = APIRouter()


def _build_tree(categories: list[NamingCategory]) -> list[NamingCategoryOut]:
    """Build a hierarchical tree from a flat list of categories."""
    by_id: dict[int, NamingCategoryOut] = {}
    roots: list[NamingCategoryOut] = []

    # First pass: convert all to schema objects without children.
    for cat in categories:
        node = NamingCategoryOut(
            id=cat.id,
            code=cat.code,
            name_he=cat.name_he,
            name_ar=cat.name_ar,
            name_en=cat.name_en,
            description=cat.description,
            parent_id=cat.parent_id,
            sort_order=cat.sort_order,
            is_active=cat.is_active,
            children=[],
        )
        by_id[cat.id] = node

    # Second pass: wire children to parents.
    for cat in categories:
        node = by_id[cat.id]
        if cat.parent_id and cat.parent_id in by_id:
            by_id[cat.parent_id].children.append(node)
        else:
            roots.append(node)

    return roots


# ── List all (flat) ──────────────────────────────────────────────────────────


@router.get("", response_model=list[NamingCategoryOut])
def list_categories(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    categories = (
        db.query(NamingCategory)
        .filter(NamingCategory.is_active.is_(True))
        .order_by(NamingCategory.sort_order, NamingCategory.name_he)
        .all()
    )
    return _build_tree(categories)


# ── Tree (including inactive, for admin views) ───────────────────────────────


@router.get("/tree", response_model=list[NamingCategoryOut])
def category_tree(
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    query = db.query(NamingCategory).order_by(
        NamingCategory.sort_order, NamingCategory.name_he
    )
    if not include_inactive:
        query = query.filter(NamingCategory.is_active.is_(True))
    return _build_tree(query.all())


# ── Create ───────────────────────────────────────────────────────────────────


@router.post("", response_model=NamingCategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    body: NamingCategoryCreate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    # Ensure unique code.
    existing = (
        db.query(NamingCategory)
        .filter(NamingCategory.code == body.code)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Category with code '{body.code}' already exists",
        )

    # Validate parent exists if provided.
    if body.parent_id is not None:
        parent = db.query(NamingCategory).filter(NamingCategory.id == body.parent_id).first()
        if not parent:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Parent category {body.parent_id} not found",
            )

    category = NamingCategory(**body.model_dump())
    db.add(category)
    db.commit()
    db.refresh(category)
    return NamingCategoryOut(
        id=category.id,
        code=category.code,
        name_he=category.name_he,
        name_ar=category.name_ar,
        name_en=category.name_en,
        description=category.description,
        parent_id=category.parent_id,
        sort_order=category.sort_order,
        is_active=category.is_active,
        children=[],
    )


# ── Update ───────────────────────────────────────────────────────────────────


@router.put("/{category_id}", response_model=NamingCategoryOut)
def update_category(
    category_id: int,
    body: NamingCategoryUpdate,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    category = db.query(NamingCategory).filter(NamingCategory.id == category_id).first()
    if not category:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Category {category_id} not found",
        )

    update_data = body.model_dump(exclude_unset=True)

    # If code is changing, ensure uniqueness.
    if "code" in update_data and update_data["code"] != category.code:
        dup = (
            db.query(NamingCategory)
            .filter(NamingCategory.code == update_data["code"])
            .first()
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Category with code '{update_data['code']}' already exists",
            )

    # Prevent setting parent to self or descendant.
    if "parent_id" in update_data:
        new_parent_id = update_data["parent_id"]
        if new_parent_id == category_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A category cannot be its own parent",
            )
        if new_parent_id is not None:
            parent = db.query(NamingCategory).filter(NamingCategory.id == new_parent_id).first()
            if not parent:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Parent category {new_parent_id} not found",
                )

    for key, val in update_data.items():
        setattr(category, key, val)

    db.commit()
    db.refresh(category)
    return NamingCategoryOut(
        id=category.id,
        code=category.code,
        name_he=category.name_he,
        name_ar=category.name_ar,
        name_en=category.name_en,
        description=category.description,
        parent_id=category.parent_id,
        sort_order=category.sort_order,
        is_active=category.is_active,
        children=[],
    )


# ── Soft-delete ──────────────────────────────────────────────────────────────


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
):
    category = db.query(NamingCategory).filter(NamingCategory.id == category_id).first()
    if not category:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Category {category_id} not found",
        )

    category.is_active = False
    db.commit()
    return None
