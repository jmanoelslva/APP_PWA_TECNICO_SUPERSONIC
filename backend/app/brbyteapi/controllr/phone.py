from typing import Any

from ..base import BrByteAPIBase
from ..response import Response

class ControllrPhone(BrByteAPIBase):

    async def phone_list(self, body: str = '') -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/phone/list', body)
    
    async def phone_create(self, body: str = '') -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/phone/create', body)
    
    async def phone_update(self, body: str = '') -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/phone/update', body)
