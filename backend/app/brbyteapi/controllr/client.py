from typing import Any

from ..base import BrByteAPIBase
from ..response import Response

class ControllrClient(BrByteAPIBase):
    async def client_list(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/client/list', body)
