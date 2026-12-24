from typing import Any, Literal, overload

from ..base import BrByteAPIBase
from .models.dp import DP
from ..response import Response

class ControllrDP(BrByteAPIBase):
    @overload
    async def dp_list(self, body: str, model_return: Literal[True]) -> Response[DP]: ...

    @overload  
    async def dp_list(self, body: str, model_return: Literal[False] = False) -> Response[dict[str, Any]]: ...

    async def dp_list(self, body: str, model_return: bool = False) -> Response[DP] | Response[dict[str, Any]]:
        response = await self.call_api_post('/controllrctl/dp/list', body)
        if model_return:
            return response.cast(DP)
        return response

    async def dp_create(self, body: str) -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/dp/create', body)
    
    @overload
    async def dp_update(self, body: str, model_return: Literal[True]) -> Response[DP]: ...

    @overload  
    async def dp_update(self, body: str, model_return: Literal[False] = False) -> Response[dict[str, Any]]: ...
    
    async def dp_update(self, body: str, model_return: bool = False) -> Response[DP] | Response[dict[str, Any]]:
        response = await self.call_api_post('/controllrctl/dp/update', body)
        if model_return:
            return response.cast(DP)
        return response

    async def dp_delete(self, dp_pk: int) -> Response[dict[str, Any]]:
        return await self.call_api_post('/controllrctl/dp/delete', f'dp_pk={dp_pk}')
