/*
 * Copyright (c) "Neo4j"
 * Neo4j Sweden AB [http://neo4j.com]
 */

import Cypher from "@neo4j/cypher-builder";
import type { Neo4jDatabaseInfo } from "../../classes/Neo4jDatabaseInfo";
import { Neo4jGraphQLError } from "../../classes/Error";

export const apocWrapper = {
    /** Whether the database supports the APOC functions used in the generated Cypher (`apoc.util.validate*`). */
    isAvailable(dbInfo: Neo4jDatabaseInfo | undefined): boolean {
        return !dbInfo?.isRelate();
    },
    /** Throws a descriptive error if APOC is not available, as `feature` cannot be translated to Cypher without it. */
    assertAvailable(dbInfo: Neo4jDatabaseInfo | undefined, feature: string, hint: string): void {
        if (!this.isAvailable(dbInfo)) {
            throw new Neo4jGraphQLError(
                `${feature} require APOC (apoc.util.validate), which is not available on Relate (${dbInfo?.toString()}). ${hint}`
            );
        }
    },
    validatePredicate(predicate: Cypher.Predicate, message: string): Cypher.Function {
        return new Cypher.Function("apoc.util.validatePredicate", [
            predicate,
            new Cypher.Literal(message),
            new Cypher.Literal([0]),
        ]);
    },
    validate(
        predicate: Cypher.Predicate,
        message: string,
        params: Cypher.List | Cypher.Literal | Cypher.Map = new Cypher.List([])
    ): Cypher.VoidProcedure {
        return new Cypher.VoidProcedure("apoc.util.validate", [predicate, new Cypher.Literal(message), params]);
    },
};
