from typing import Any

from ..base import BrByteAPIBase
from ..response import Response

class ControllrAddress(BrByteAPIBase):
    async def address_update(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/addresses/update', body)
