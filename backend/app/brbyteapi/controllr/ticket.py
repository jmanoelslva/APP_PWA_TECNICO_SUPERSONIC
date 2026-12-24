from typing import Any

from ..base import BrByteAPIBase
from ..response import Response

class ControllrTicket(BrByteAPIBase):
    async def ticket_list(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/support_ctl/ticket/list', body)
