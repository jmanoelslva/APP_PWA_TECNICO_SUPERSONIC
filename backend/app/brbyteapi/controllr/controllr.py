from .acl_user import ControllrACLUser
from .address import ControllrAddress
from .annex import ControllrAnnex
from .client import ControllrClient
from .contract import ControllrContract
from .cpe import ControllrCPE
from .invoice import ControllrInvoice
from .dp import ControllrDP
from .login import ControllrLogin
from .onu import ControllrONU
from .op import ControllrOp
from .phone import ControllrPhone
from .plan import ControllrPlan
from .session_online import ControllrSessionOnline
from .ticket import ControllrTicket

class AsyncControllr(
    ControllrACLUser,
    ControllrAddress,
    ControllrAnnex,
    ControllrClient,
    ControllrContract,
    ControllrCPE,
    ControllrInvoice,
    ControllrDP,
    ControllrLogin,
    ControllrONU,
    ControllrOp,
    ControllrPhone,
    ControllrPlan,
    ControllrSessionOnline,
    ControllrTicket
):
    pass
