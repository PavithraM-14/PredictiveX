"""engineer assignment + notifications

Revision ID: 0002
Revises: 0001
Create Date: 2026-09-24 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa
import app.database


revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('machines', schema=None) as batch_op:
        batch_op.add_column(sa.Column('assigned_engineer_id', sa.Integer(), nullable=True))
        batch_op.create_index('ix_machines_assigned_engineer', ['assigned_engineer_id'], unique=False)
        batch_op.create_foreign_key(
            'fk_machines_assigned_engineer', 'users', ['assigned_engineer_id'], ['user_id'], ondelete='SET NULL'
        )

    op.create_table('notifications',
    sa.Column('notification_id', sa.Integer(), autoincrement=True, nullable=False),
    sa.Column('user_id', sa.Integer(), nullable=False),
    sa.Column('machine_id', sa.Integer(), nullable=True),
    sa.Column('type', sa.String(length=32), nullable=False),
    sa.Column('message', sa.String(length=512), nullable=False),
    sa.Column('is_read', sa.Boolean(), nullable=False),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['machine_id'], ['machines.machine_id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.user_id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('notification_id')
    )
    with op.batch_alter_table('notifications', schema=None) as batch_op:
        batch_op.create_index('ix_notifications_user_created', ['user_id', 'created_at'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('notifications', schema=None) as batch_op:
        batch_op.drop_index('ix_notifications_user_created')
    op.drop_table('notifications')

    with op.batch_alter_table('machines', schema=None) as batch_op:
        batch_op.drop_constraint('fk_machines_assigned_engineer', type_='foreignkey')
        batch_op.drop_index('ix_machines_assigned_engineer')
        batch_op.drop_column('assigned_engineer_id')
