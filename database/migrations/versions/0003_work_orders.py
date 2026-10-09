"""maintenance records become work orders (assignee, priority, start time, notes); machine assignment removed

Revision ID: 0003
Revises: 0002
Create Date: 2026-10-09 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('maintenance_logs', schema=None) as batch_op:
        batch_op.add_column(sa.Column('assigned_to_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('priority', sa.String(length=16), nullable=False, server_default='MEDIUM'))
        batch_op.add_column(sa.Column('started_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('completion_notes', sa.Text(), nullable=True))
        batch_op.create_foreign_key('fk_maint_assignee', 'users', ['assigned_to_id'], ['user_id'], ondelete='SET NULL')
        batch_op.create_index('ix_maint_assignee_status', ['assigned_to_id', 'status'], unique=False)

    # history written by engineers belongs to them
    op.execute("UPDATE maintenance_logs SET assigned_to_id = user_id WHERE user_id IN (SELECT user_id FROM users WHERE role = 'engineer')")
    # a machine that was assigned to an engineer becomes an open work order, so nobody loses access mid-job
    op.execute(
        "INSERT INTO maintenance_logs (machine_id, user_id, assigned_to_id, action_type, description, status, priority, created_at, updated_at) "
        "SELECT machine_id, NULL, assigned_engineer_id, 'inspection', 'Migrated from machine assignment', 'scheduled', 'MEDIUM', "
        "CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM machines WHERE assigned_engineer_id IS NOT NULL"
    )

    with op.batch_alter_table('machines', schema=None) as batch_op:
        batch_op.drop_constraint('fk_machines_assigned_engineer', type_='foreignkey')
        batch_op.drop_index('ix_machines_assigned_engineer')
        batch_op.drop_column('assigned_engineer_id')


def downgrade() -> None:
    with op.batch_alter_table('machines', schema=None) as batch_op:
        batch_op.add_column(sa.Column('assigned_engineer_id', sa.Integer(), nullable=True))
        batch_op.create_index('ix_machines_assigned_engineer', ['assigned_engineer_id'], unique=False)
        batch_op.create_foreign_key('fk_machines_assigned_engineer', 'users', ['assigned_engineer_id'], ['user_id'], ondelete='SET NULL')
    with op.batch_alter_table('maintenance_logs', schema=None) as batch_op:
        batch_op.drop_index('ix_maint_assignee_status')
        batch_op.drop_constraint('fk_maint_assignee', type_='foreignkey')
        batch_op.drop_column('completion_notes')
        batch_op.drop_column('started_at')
        batch_op.drop_column('priority')
        batch_op.drop_column('assigned_to_id')
