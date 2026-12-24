from typing import Any

from ..base import BrByteAPIBase
from ..response import Response

class ControllrInvoice(BrByteAPIBase):
    async def invoice_list(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/invoice_ctl/invoice/list', body)
    
    async def observation_create(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/invoice_ctl/observation/create', body)
