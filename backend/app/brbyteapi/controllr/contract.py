from typing import Any

from ..base import BrByteAPIBase
from ..response import Response

class ControllrContract(BrByteAPIBase):
    async def contract_list(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/contract/list', body)
