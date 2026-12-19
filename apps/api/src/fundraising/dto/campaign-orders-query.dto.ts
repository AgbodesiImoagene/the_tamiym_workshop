import { PageQueryDto } from '../../common/pagination';

/** Query of `GET /campaigns/:id/orders` (TTW-139, shared page contract since TTW-356). */
export class CampaignOrdersQueryDto extends PageQueryDto {}
