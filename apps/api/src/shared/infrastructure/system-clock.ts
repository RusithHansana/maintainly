import { Injectable } from "@nestjs/common";
import { Clock } from "../domain/clock.port";

@Injectable()
export class SystemClock extends Clock {
    now() { return new Date(); }
}