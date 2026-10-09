"""ORM models. Import everything here so Alembic / create_all see all tables."""
from .user import User, UserRole  # noqa: F401
from .machine import Machine, MachineStatus  # noqa: F401
from .sensor import Sensor, SensorReading, SensorType, SENSOR_DEFAULTS  # noqa: F401
from .prediction import Prediction, AlertFactor  # noqa: F401
from .alert import Alert  # noqa: F401
from .maintenance import MaintenanceLog  # noqa: F401
from .app_setting import AppSetting  # noqa: F401
from .notification import Notification  # noqa: F401
