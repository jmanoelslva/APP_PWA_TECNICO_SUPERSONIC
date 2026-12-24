from enum import Enum

from ...default_enum import DefaultEnum

class OLTVendor(DefaultEnum, Enum):
    ALL         = -1
    UNKNOWN     = 0
    FIBERHOME   = 1
    DIGISTAR    = 2
    HUAWEI      = 3
    ZTE         = 4
    PARKS       = 5
    VSOL        = 6
    FURUKAWA    = 7
    DATACOM     = 8
    INTELBRAS   = 11
    CDATA       = 16

    DEFAULT = UNKNOWN
